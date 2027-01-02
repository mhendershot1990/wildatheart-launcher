// @vitest-environment node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ClipMessage } from "../copies/clips";
import type { ApiCall, ApiResult } from "../copyd/serverClient";
import { footageOf, toRenderClip } from "./footage";
import { createProxies, type ProxiesDeps } from "./proxies";
import type { Made } from "./resolve";

vi.mock("electron", () => ({ app: {} }));

const URL = "https://server";
const CHOICE = { type: "small", label: "Small copies", preset: "P", project: "R" };

let root: string;
const at = (...names: string[]) => path.join(root, ...names);
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "proxies-"));
  for (const folder of ["NAS", "CLOUD"]) fs.mkdirSync(at(folder));
  for (const clip of ["C1", "C2"]) fs.writeFileSync(at("NAS", `${clip}.mxf`), "camera");
});
afterEach(() => fs.rmSync(root, { recursive: true }));

const footage = ["C1", "C2"].map((name) => ({ clip: `id-${name}`, name, file: "" }));
const withFiles = () => footage.map((f) => ({ ...f, file: at("NAS", `${f.name}.mxf`) }));

/** A server that holds places and keeps what is registered. */
function fakeServer() {
  const held = new Map<string, unknown>();
  const registered: { made_from: string[]; files: { path: string; size: number }[] }[] = [];
  const down = new Set<string>();
  const ok = (data: unknown): ApiResult => ({ ok: true, status: 200, data });
  async function call(method: string, url: string, { body }: ApiCall = {}): Promise<ApiResult> {
    const ask = body as { id: string; file_names: string[] } | undefined;
    const last = url.split("/").at(-1)!;
    if (down.has(last)) return { ok: false, status: 0, error: { code: "x", message: "offline" } };
    if (last === "place") return ok({ folder: "S/A001", absolute_folder: at("CLOUD/S/A001") });
    if (last === "reserve") {
      const file = `S/A001/${ask!.file_names[0]}`;
      held.set(ask!.id, {
        files: [{ location: "cloud", path: file, absolute_path: at("CLOUD", file) }],
      });
      return ok(held.get(ask!.id));
    }
    if (method === "GET") return ok(held.get(last));
    if (method === "DELETE") held.delete(last);
    else registered.push(body as (typeof registered)[number]);
    return ok(null);
  }
  return { call, held, registered, down };
}

function setup(change: Partial<ProxiesDeps> = {}) {
  const server = fakeServer();
  const render = vi.fn<ProxiesDeps["render"]>(async ({ clips }) =>
    clips.map(({ folder }): Made => {
      fs.writeFileSync(path.join(folder, "clip1.mov"), "proxy");
      return { file: path.join(folder, "clip1.mov") };
    }),
  );
  const deps = { server, serverUrl: () => URL, isResolveOpen: async () => false, render };
  const start = () => createProxies({ ...deps, file: at("proxies.json"), ...change });
  return { server, render, start };
}

const settled = (proxies: ReturnType<typeof createProxies>, state: string) =>
  vi.waitFor(() => expect(proxies.proxyState("j")?.state).toBe(state));

it("makes, files and registers a proxy of each clip, and leaves nothing behind", async () => {
  const { server, render, start } = setup();
  const proxies = start();
  proxies.add("j", "h", CHOICE, withFiles());
  await settled(proxies, "done");
  expect(proxies.proxyState("j")).toEqual({ state: "done", files: 2 });
  expect(render.mock.calls[0][0]).toMatchObject({ preset: "P", project: "R" });
  expect(server.registered).toEqual(
    ["C1", "C2"].map((name) => ({
      id: expect.any(String),
      type: "small",
      belongs_to: "h",
      name,
      made_from: [`id-${name}`],
      files: [{ location: "cloud", path: `S/A001/${name}.mov`, size: 5 }],
    })),
  );
  expect(fs.readdirSync(at("CLOUD/S/A001"))).toEqual(["C1.mov", "C2.mov"]);
  await vi.waitFor(() => expect(fs.readdirSync(at("CLOUD"))).toEqual(["S"]));
});

it("waits while Resolve is open, or a drive is away", async () => {
  let isOpen = true;
  const { render, start } = setup({ isResolveOpen: async () => isOpen });
  const proxies = start();
  proxies.add("j", "h", CHOICE, withFiles());
  const note = (text: string) =>
    vi.waitFor(() =>
      expect(proxies.proxyState("j")).toEqual({
        state: "waiting",
        note: expect.stringContaining(text),
      }),
    );
  await note("Resolve to close");
  isOpen = false;
  fs.renameSync(at("CLOUD"), at("AWAY"));
  await proxies.work();
  await note("to be connected");
  expect(render).not.toHaveBeenCalled();
  fs.renameSync(at("AWAY"), at("CLOUD"));
  await proxies.work();
  await settled(proxies, "done");
});

it("only makes what is missing when it tries again", async () => {
  const { server, render, start } = setup();
  const proxies = start();
  render.mockImplementationOnce(async ({ clips }) => {
    fs.writeFileSync(path.join(clips[0].folder, "clip1.mov"), "proxy");
    return [{ file: path.join(clips[0].folder, "clip1.mov") }, { problem: "Resolve says: Failed" }];
  });
  proxies.add("j", "h", CHOICE, withFiles());
  await settled(proxies, "failed");
  expect(proxies.proxyState("j")).toMatchObject({ problem: "C2: Resolve says: Failed." });
  proxies.makeAgain("j");
  await settled(proxies, "done");
  expect(render.mock.calls[1][0].clips.map((c) => c.file)).toEqual([at("NAS/C2.mxf")]);
  expect(server.registered).toHaveLength(2);
});

it("doesn't make them again when the server was away at the end, also after a restart", async () => {
  const { server, render, start } = setup();
  server.down.add("assets");
  const first = start();
  first.add("j", "h", CHOICE, withFiles());
  await vi.waitFor(() =>
    expect(first.proxyState("j")).toEqual({ state: "waiting", note: "Can't reach the server" }),
  );
  server.down.clear();
  const second = start();
  await second.work();
  expect(second.proxyState("j")).toEqual({ state: "done", files: 2 });
  expect(render).toHaveBeenCalledTimes(1);
  expect(server.registered).toHaveLength(2);
});

it("never replaces a file that is already there, and gives the name back", async () => {
  const { server, start } = setup();
  fs.mkdirSync(at("CLOUD/S/A001"), { recursive: true });
  fs.writeFileSync(at("CLOUD/S/A001/C1.mov"), "old");
  const proxies = start();
  proxies.add("j", "h", CHOICE, withFiles());
  await settled(proxies, "failed");
  expect(proxies.proxyState("j")).toMatchObject({ problem: expect.stringContaining("already") });
  expect(fs.readFileSync(at("CLOUD/S/A001/C1.mov"), "utf8")).toBe("old");
  expect(server.held.size).toBe(0);
});

it("stops when asked, and goes on next time when Relay quits", async () => {
  const { render, start } = setup();
  render.mockImplementation(
    (_job, _progress, signal) =>
      new Promise((_, reject) => signal.addEventListener("abort", () => reject(new Error("x")))),
  );
  const proxies = start();
  proxies.add("j", "h", CHOICE, withFiles());
  await vi.waitFor(() => expect(render).toHaveBeenCalledTimes(1));
  proxies.stopMaking("j");
  await settled(proxies, "failed");
  expect(proxies.proxyState("j")).toEqual({ state: "failed", problem: "Stopped." });
  proxies.makeAgain("j");
  await vi.waitFor(() => expect(render).toHaveBeenCalledTimes(2));
  proxies.quit();
  const next = start();
  void next.work();
  await vi.waitFor(() => expect(render).toHaveBeenCalledTimes(3));
});

it("gives Resolve one file per clip", () => {
  const file = (name: string, more = {}) => ({ path: `P/A001/${name}`, sidecar: false, ...more });
  const clip = (...files: object[]) =>
    footageOf({ id: "c", name: "C", files } as unknown as ClipMessage, "P/A001", "/Volumes/NAS/X");
  const red = clip(file("C_002.R3D"), file("C_001.R3D"), file("C.RMD", { sidecar: true }));
  expect(red.map((f) => f.file)).toEqual(["/Volumes/NAS/X/C_001.R3D"]);
  const [frames] = clip(file("C.####.arx", { frames: "999-1000,1002" }));
  expect(toRenderClip(frames, "/out")).toEqual({
    file: "/Volumes/NAS/X/C.####.arx",
    folder: "/out",
    sequence: { FilePath: "/Volumes/NAS/X/C.%04d.arx", StartIndex: 999, EndIndex: 1002 },
  });
});
