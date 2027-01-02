// @vitest-environment node
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ServerCopy } from "../../shared/copies";
import type { ApiResult, ServerClient } from "../copyd/serverClient";
import type { JsonObject } from "../../shared/copyd";
import type { ClipLine } from "./clipList";
import { createRegister } from "./register";
import { createServerCopies } from "./serverCopies";

const URL = "https://server";
const VERIFIED = { d1: { state: "verified", xxh64: "aa" } };

const CLIPS: ClipLine[] = [
  {
    name: "C1",
    files: [
      { path: "C1.mxf", role: "essence" },
      { path: "C1.xml", role: "sidecar" },
    ],
  },
  { cardFiles: [{ path: "INDEX.xml" }] },
];

let root: string;
const at = (...names: string[]) => path.join(root, ...names);
beforeEach(() => {
  root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "server-copies-")));
  for (const folder of ["SHUTTLE/A001", "NAS"]) fs.mkdirSync(at(folder), { recursive: true });
});
afterEach(() => fs.rmSync(root, { recursive: true }));

const ndjson = (name: string, lines: JsonObject[]) => {
  fs.writeFileSync(at(name), lines.map((line) => JSON.stringify(line)).join("\n"));
  return at(name);
};

function setup(answer: (url: string) => ApiResult, clips = CLIPS) {
  const call = vi.fn<ServerClient["call"]>(async (_method, url) => answer(url));
  const tag = {
    serverUrl: URL,
    type: "t",
    home: "h",
    location: "nas",
    folder: "P/A001",
    pathName: "Flat",
  };
  const job = {
    jobId: "j-1",
    label: "A001",
    state: "completed",
    finishedAt: "2026-12-31T10:00:00.000Z",
    destinations: [{ rootPath: "/Volumes/NAS/P/A001" }],
    metadata: { server: { ...tag, fields: { reel: "A001" } } },
  };
  const request = vi.fn(async (cmd: string) => {
    if (cmd === "job") return job;
    if (cmd === "transferLog") {
      const paths = clips
        .flatMap((c) => [...(c.files ?? []), ...(c.cardFiles ?? [])])
        .map((f) => f.path);
      const lines = paths.map((p) => ({ path: p, size: 5, destinations: VERIFIED }));
      return { transferLogPath: ndjson("log", [{ schema: "x" }, ...lines]) };
    }
    return { clipsPath: ndjson("clips", clips as JsonObject[]) };
  });
  const deps = {
    copyd: async () => ({ request }) as never,
    server: { call },
    serverUrl: () => URL,
  };
  const onRegistered = vi.fn();
  const start = () => createRegister({ ...deps, file: at("registered.json"), onRegistered });
  return { deps, call, request, start, onRegistered };
}

const ready = () => ({
  event: "metadataReady",
  jobId: "j-1",
  metadataPath: ndjson("metadata", [{ path: "C1.mxf", format: "mxf", fields: { fps: "25" } }]),
});

const ok = (data: unknown = {}): ApiResult => ({ ok: true, status: 200, data });
const failed = (status: number, message: string): ApiResult => ({
  ok: false,
  status,
  error: { code: status ? "asset_refused" : "network_error", message },
});

it("copies to the server's folder, and gives files a folder of their own in a shared one", async () => {
  const place = { location: "nas", folder: "P/X", absolute_folder: at("NAS/P/X") };
  const { deps, call } = setup(() => ok(place));
  const startAll = vi.fn(async () => [{ jobId: "j-1" }] as never);
  const onStarted = vi.fn();
  const copies = createServerCopies({ ...deps, startAll, onStarted });
  const source = at("SHUTTLE/A001");
  const chosen = { type: "t", home: "h", pathName: "Flat", location: "nas", fields: {} };
  const ask: ServerCopy = { ...chosen, source, keepsName: false };

  expect(await copies.target(ask)).toBe(at("NAS/P/X"));
  const body = { type: "t", belongs_to: "h", path_name: "Flat", location: "nas", fields: {} };
  expect(call).toHaveBeenCalledWith("POST", "/api/v2/place", { body });
  await copies.startOnServer([{ ...ask, keepsName: true }]);
  const server = { ...chosen, serverUrl: URL };
  expect(startAll).toHaveBeenCalledWith(
    [
      {
        source,
        targets: [at("NAS/P/X/A001")],
        label: "A001",
        metadata: { server: { ...server, location: "nas", folder: "P/X/A001" } },
      },
    ],
    onStarted,
  );

  fs.mkdirSync(at("NAS/P/X"), { recursive: true });
  fs.writeFileSync(at("NAS/P/X/old.mov"), "x");
  await expect(copies.startOnServer([ask])).rejects.toThrow("already exists");
  fs.rmSync(at("NAS"), { recursive: true });
  await expect(copies.target(ask)).rejects.toThrow("Is the drive connected?");
});

it("tells a shuttle with cards on it from a card", async () => {
  fs.mkdirSync(at("SHUTTLE/SOUND"));
  fs.writeFileSync(at("SHUTTLE/notes.txt"), "x");
  const { deps } = setup(() => ok());
  const cards = new Set<string>();
  const request = vi.fn(async (_cmd: string, { source }: { source: string }) => ({
    manifestPath: at("none"),
    isCameraCard: cards.has(source),
  }));
  const copyd = async () => ({ request }) as never;
  const copies = createServerCopies({ ...deps, copyd, startAll: vi.fn(), onStarted: vi.fn() });
  const folders = [at("SHUTTLE/A001"), at("SHUTTLE/SOUND")];
  cards.add(at("SHUTTLE"));
  expect(await copies.folders(at("SHUTTLE"))).toEqual({ isCard: true, folders, looseFiles: 1 });
  cards.add(at("SHUTTLE/A001"));
  expect((await copies.folders(at("SHUTTLE"))).isCard).toBe(false);
});

it("registers a clip with its sidecars, then the card's own files", async () => {
  const { start, call, onRegistered } = setup(() => ok());
  const register = start();
  register.onEvent(ready());
  await vi.waitFor(() => expect(register.registration("j-1")).toEqual({ state: "done", clips: 1 }));
  const bodies = call.mock.calls.map((c) => c[2]?.body as { files: JsonObject[] });
  expect(bodies[0]).toMatchObject({
    type: "t",
    belongs_to: "h",
    name: "C1",
    fields: { reel: "A001" },
    path_name: "Flat",
    location: "nas",
    metadata: { format: "mxf", fps: "25" },
  });
  expect(bodies[0].files.map((f) => [f.path, f.sidecar])).toEqual([
    ["P/A001/C1.xml", true],
    ["P/A001/C1.mxf", false],
  ]);
  expect(bodies[1]).toMatchObject({ name: "A001", files: [{ path: "P/A001/INDEX.xml" }] });
  const clip = (call.mock.calls[0][2]?.body as { id: string }).id;
  expect(onRegistered).toHaveBeenCalledWith("j-1", expect.objectContaining({ home: "h" }), [
    { clip, name: "C1", file: "/Volumes/NAS/P/A001/C1.mxf" },
  ]);
});

it("registers an image sequence as one file", async () => {
  const files = ["R.0999.arx", "R.1000.arx", "R.1002.arx"].map((p) => ({
    path: p,
    role: "essence",
  }));
  const { start, call } = setup(() => ok(), [{ name: "R", rule: "arri", files }]);
  start().onEvent(ready());
  await vi.waitFor(() => expect(call).toHaveBeenCalled());
  const body = call.mock.calls[0][2]?.body as { files: JsonObject[] };
  const lines = "R.0999.arx aa\nR.1000.arx aa\nR.1002.arx aa\n";
  expect(body.files).toEqual([
    expect.objectContaining({
      path: "P/A001/R.####.arx",
      frames: "999-1000,1002",
      size: 15,
      checksum: `frames-sha256:${createHash("sha256").update(lines).digest("hex")}`,
    }),
  ]);
});

it("waits while the server is down, also after a restart, and sends the same ids", async () => {
  let answer = failed(0, "offline");
  const { start, call, request } = setup(() => answer);
  const first = start();
  first.onEvent(ready());
  await vi.waitFor(() =>
    expect(first.registration("j-1")).toMatchObject({ problem: "C1: offline" }),
  );

  const second = start();
  await second.sendWaiting();
  expect(request).not.toHaveBeenCalledWith("probe", expect.anything());
  answer = ok();
  await second.sendWaiting();
  expect(request).toHaveBeenCalledWith("probe", { jobId: "j-1" });
  second.onEvent(ready());
  await vi.waitFor(() => expect(second.registration("j-1")?.state).toBe("done"));
  const ids = call.mock.calls.flatMap((c) => (c[2]?.body as { id?: string } | undefined)?.id ?? []);
  expect(ids[1]).toBe(ids[0]);
});

it("keeps the server's reason when it refuses a clip", async () => {
  const { start } = setup(() => failed(422, "no such type"));
  const register = start();
  register.onEvent(ready());
  await vi.waitFor(() =>
    expect(register.registration("j-1")).toEqual({ state: "refused", problem: "C1: no such type" }),
  );
});
