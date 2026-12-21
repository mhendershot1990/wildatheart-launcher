// @vitest-environment node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { frameExtensions } from "./fileTypes";
import { createOffloadFlow } from "./offload";
import { fakeServer } from "./testing";
import type { CommitOut, OffloadOut } from "./types";

// The server's editable frame list reaches wah-copyd's scan and both startJob calls; when it
// can't be read the param is left out (wah-copyd's default) and the offload goes ahead.

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "copyd-filetypes-"));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const OFFLOAD = {
  uuid: "off-1",
  roll_name: "A001",
  source_root: "/Volumes/A001",
  destinations: [{ label: "NAS", attempt: 1, absolute_destination_path: "/Volumes/NAS/A001" }],
} as unknown as OffloadOut;
const COMMIT = { offload: OFFLOAD, plan_pages: 1 } as unknown as CommitOut;
const LINES = [
  { path: "a.R3D", clip: "A", action: "copy", asset_type: "ocf", target_folder: "Footage/A" },
  { path: "b.mov", clip: "b", action: "in_place", asset_type: "ocf", target_folder: null },
];
const FRAME = ["dpx", "exr", "jpg"];

function setup(fileTypes: { status: number; data?: unknown }) {
  const server = fakeServer((call) =>
    call.path === "/api/v1/file-types"
      ? fileTypes
      : { status: 200, data: { page: 1, pages: 1, lines: LINES } },
  );
  const calls: Array<{ cmd: string; params: Record<string, unknown> }> = [];
  const copyd = {
    request: async (cmd: string, params: Record<string, unknown> = {}) => {
      calls.push({ cmd, params });
      return { jobId: `J-${String(params.mode)}` };
    },
  } as never;
  return { flow: createOffloadFlow({ copyd, server, planDir: dir }), calls, server };
}

describe("offload flow frame list", () => {
  it("passes the server's frame list to scan and to the copy and index jobs", async () => {
    const { flow, calls, server } = setup({ status: 200, data: { frame: FRAME, video: ["mov"] } });
    await flow.scan("/Volumes/A001");
    await flow.start(COMMIT);
    const [scan, copy, index] = calls;
    expect(scan).toEqual({
      cmd: "scan",
      params: { source: "/Volumes/A001", frameExtensions: FRAME },
    });
    expect(copy.params).toMatchObject({ mode: "offload", frameExtensions: FRAME });
    expect(index.params).toMatchObject({ mode: "index", frameExtensions: FRAME });
    const reads = server.calls.filter((c) => c.path === "/api/v1/file-types");
    expect(reads.map((c) => c.method)).toEqual(["GET", "GET"]); // once for scan, once for start
  });

  it("leaves the param out and still starts when the list can't be read", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { flow, calls } = setup({ status: 503 });
    await flow.scan("/Volumes/A001");
    const started = await flow.start(COMMIT);
    expect(started.copyJob.jobId).toBe("J-offload");
    for (const { params } of calls) expect(params).not.toHaveProperty("frameExtensions");
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("default frame list"));
    warn.mockRestore();
  });
});

describe("frameExtensions", () => {
  it("rejects a malformed response and a thrown call", async () => {
    const warn = vi.fn();
    const bad = fakeServer(() => ({ status: 200, data: { frame: ["exr", 3] } }));
    expect(await frameExtensions(bad, warn)).toBeUndefined();
    const throwing = { call: () => Promise.reject(new Error("boom")) };
    expect(await frameExtensions(throwing, warn)).toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(2);
  });
});
