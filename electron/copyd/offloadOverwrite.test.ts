// @vitest-environment node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createOffloadFlow } from "./offload";
import { fakeServer } from "./testing";
import type { CommitOut, OffloadOut } from "./types";

// wah-copyd refuses existing targets unless startJob says `overwrite`: the flow must send it only
// when the engine handler passes the user's confirmation, never from the renderer's options.

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "copyd-overwrite-"));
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

function setup() {
  const server = fakeServer((call) =>
    call.path === "/api/v1/file-types"
      ? { status: 200, data: { frame: ["exr"] } }
      : { status: 200, data: { page: 1, pages: 1, lines: LINES } },
  );
  const calls: Array<Record<string, unknown>> = [];
  const copyd = {
    request: async (_cmd: string, params: Record<string, unknown> = {}) => {
      calls.push(params);
      return { jobId: `J-${String(params.mode)}` };
    },
  } as never;
  return { flow: createOffloadFlow({ copyd, server, planDir: dir }), calls };
}

describe("offload flow overwrite", () => {
  it("passes overwrite to the copy job only when the caller confirmed it", async () => {
    const { flow, calls } = setup();
    await flow.start(COMMIT, {}, true);
    const [copy, index] = calls;
    expect(copy).toMatchObject({ mode: "offload", overwrite: true });
    expect(index.mode).toBe("index");
    expect(index).not.toHaveProperty("overwrite"); // in place: nothing is written
  });

  it("leaves it out otherwise, even when options ask for it", async () => {
    const { flow, calls } = setup();
    await flow.start(COMMIT, { overwrite: true } as never);
    expect(calls[0]).toMatchObject({ mode: "offload" });
    expect(calls[0]).not.toHaveProperty("overwrite");
  });
});
