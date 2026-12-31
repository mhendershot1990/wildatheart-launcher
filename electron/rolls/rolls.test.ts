// @vitest-environment node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiResult, ServerClient } from "../copyd/serverClient";
import type { JsonObject } from "../copyd/types";
import { createRolls } from "./rolls";

const FOLDER = "01_EVENTS/WAHR/2026/x/01_ORIGINALS/VIDEO/01/A002";
const FIELDS = { day: "01", session: "", camera: "A", roll: "A002" };
const REQUEST = { source: "/card/A002", home: "p-1", fields: FIELDS };

type Request = (cmd: string, params?: JsonObject) => Promise<unknown>;

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "rolls-"));
});

function ndjson(name: string, lines: JsonObject[]): string {
  const file = path.join(dir, name);
  fs.writeFileSync(file, lines.map((l) => JSON.stringify(l)).join("\n"));
  return file;
}

function setup(files: string[] = ["C001.braw", "C002.braw"], answer?: ApiResult) {
  const manifestPath = ndjson(
    "manifest",
    files.map((f) => ({ path: f, size: 5 })),
  );
  const copied = (f: string, state: string) => ({
    path: f,
    size: 5,
    destinations: { d1: { state, target: f, xxh64: "aa" } },
  });
  const transferLogPath = ndjson("log", [
    { schema: "wah-transfer-log/1", finishedAt: "2026-12-30T10:00:00.000Z" },
    copied("C001.braw", "verified"),
    copied("C002.braw", "failed"),
    { summary: {} },
  ]);
  const replies: Record<string, unknown> = {
    scan: { manifestPath },
    startJob: { jobId: "j-1" },
    transferLog: { transferLogPath },
  };
  const request = vi.fn<Request>(async (cmd) => replies[cmd]);
  const place = { location: "nas", folder: FOLDER, absolute_folder: `${dir}/${FOLDER}` };
  const call = vi.fn<ServerClient["call"]>(
    async (_method, url) =>
      answer ?? { ok: true, status: 200, data: url.endsWith("/place") ? place : {} },
  );
  const onResult = vi.fn();
  const copyd = async () => ({ request }) as never;
  return { rolls: createRolls({ copyd, server: { call }, onResult }), request, call, onResult };
}

describe("copying a roll", () => {
  it("copies into the folder the server gives", async () => {
    const { rolls, request, call } = setup();
    await rolls.start(REQUEST);
    expect(call).toHaveBeenCalledWith("POST", "/api/v2/place", {
      body: { type: "ocf", belongs_to: "p-1", fields: FIELDS },
    });
    expect(request).toHaveBeenLastCalledWith("startJob", {
      source: "/card/A002",
      destinations: [`${dir}/${FOLDER}`],
      label: "A002",
      metadata: { roll: { home: "p-1", location: "nas", folder: FOLDER, fields: FIELDS } },
    });
  });

  it("copies nothing when a clip is already there", async () => {
    const { rolls, request } = setup();
    fs.mkdirSync(`${dir}/${FOLDER}`, { recursive: true });
    fs.writeFileSync(`${dir}/${FOLDER}/C002.braw`, "x");
    await expect(rolls.start(REQUEST)).rejects.toThrow("C002.braw is already in");
    expect(request).not.toHaveBeenCalledWith("startJob", expect.anything());
  });

  it("only takes BRAW", async () => {
    await expect(setup(["C001.braw", "x.mov"]).rolls.start(REQUEST)).rejects.toThrow("x.mov");
    await expect(setup([]).rolls.start(REQUEST)).rejects.toThrow("no clips");
  });
});

describe("sending a copied roll", () => {
  const ready = () => ({
    event: "metadataReady",
    jobId: "j-1",
    metadata: { roll: { home: "p-1", location: "nas", folder: FOLDER, fields: FIELDS } },
    metadataPath: ndjson("metadata", [
      { path: "C001.braw", format: "braw", fields: { fps: "24000/1001" } },
    ]),
  });

  it("sends each verified clip, with the same id every time", async () => {
    const { rolls, call, onResult } = setup();
    rolls.onEvent(ready());
    await vi.waitFor(() => expect(onResult).toHaveBeenCalledWith({ jobId: "j-1", clips: 1 }));
    rolls.onEvent(ready());
    await vi.waitFor(() => expect(call).toHaveBeenCalledTimes(2));
    const [first, second] = call.mock.calls.map((c) => c[2]?.body as { id: string });
    expect(first).toMatchObject({
      type: "ocf",
      belongs_to: "p-1",
      name: "C001",
      files: [{ location: "nas", path: `${FOLDER}/C001.braw`, size: 5, checksum: "xxh64:aa" }],
      metadata: { format: "braw", fps: "24000/1001" },
    });
    expect(second.id).toBe(first.id);
  });

  it("says why when the server can't be reached", async () => {
    const down = { code: "network_error", message: "offline" };
    const { rolls } = setup(undefined, { ok: false, status: 0, error: down });
    rolls.onEvent(ready());
    await vi.waitFor(() => expect(rolls.results()[0]?.error).toBe("C001: offline"));
  });

  it("ignores copies that aren't rolls", async () => {
    const { rolls, request } = setup();
    rolls.onEvent({ event: "metadataReady", jobId: "j-2" });
    expect(request).not.toHaveBeenCalled();
  });
});
