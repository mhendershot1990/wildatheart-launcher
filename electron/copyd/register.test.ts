// @vitest-environment node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Ctx } from "./flowContext";
import { readManifestFiles } from "./ndjson";
import { addJobs, commit, editFor, stage, update } from "./register";
import { commitOut, copyJob, fakeServer, offloadOut, registration } from "./testing";
import type { ScanResult } from "./types";

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "copyd-register-"));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const OFFLOAD = offloadOut({ status: "registering", camera_uuid: "c-1", jobs: [] });

function card(): ScanResult {
  const manifestPath = path.join(dir, "m.ndjson");
  const lines = [
    { schema: "wah-manifest/1" },
    { path: "A/x.R3D", size: 5, kind: "video", clip: "x", mtime: "2026-01-01T00:00:00Z" },
    { path: ".DS_Store", size: 1, kind: "other" },
    { summary: { files: 2 } },
  ];
  fs.writeFileSync(manifestPath, lines.map((l) => JSON.stringify(l)).join("\n"));
  const base = { clipCount: 1, isCameraCard: true, kinds: {}, vendor: null, reelName: null };
  return { manifestPath, fileCount: 2, totalBytes: 6, ...base };
}

function ctxFor(server: ReturnType<typeof fakeServer>): Ctx {
  return {
    copyd: { request: async () => ({}) as never },
    server,
    planDir: dir,
    newKey: () => "k",
    hold: (fn) => fn(),
    progress: () => undefined,
  };
}

describe("staging and committing", () => {
  it("stages (POST + pages), PATCHes, then commits with the staged page count", async () => {
    const server = fakeServer((c) => ({
      status: 200,
      data: c.method === "POST" && c.path === "/api/v1/offloads" ? OFFLOAD : {},
    }));
    const ctx = ctxFor(server);
    const reg = registration({ tags: { A: { asset_type: "graphics" } } });
    const staged = await stage(ctx, reg, card());
    expect(staged).toEqual({ offload: OFFLOAD, pages: 1 });
    expect(server.calls[0].body).toMatchObject({ ...reg, file_count: 2, bytes: 6 });
    await update(ctx, "off-1", editFor(reg, OFFLOAD));
    await commit(ctx, staged, card());
    expect(server.calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      "POST /api/v1/offloads",
      "POST /api/v1/offloads/off-1/manifest",
      "PATCH /api/v1/offloads/off-1",
      "POST /api/v1/offloads/off-1/manifest/commit",
    ]);
    expect(server.calls[3].body).toEqual({ pages: 1, file_count: 2, bytes: 6 });
  });

  it("turns a refused commit into a message to act on, keeping the code", async () => {
    const error = {
      code: "missing_variables",
      message: "The copy plan needs: Camera.",
      details: {
        variables: [
          { name: "camera", label: "Camera" },
          { name: "day", label: "Shoot day" },
        ],
      },
    };
    const server = fakeServer(() => ({ status: 422, data: { error } }));
    const staged = { offload: OFFLOAD, pages: 1 };
    await expect(commit(ctxFor(server), staged, card())).rejects.toMatchObject({
      code: "missing_variables",
      message: "Still needed: Camera, Shoot day. Fill them in, then start again.",
    });
  });
});

describe("editFor", () => {
  it("re-sends the choices, and only the roll values that changed", () => {
    const reg = registration({
      roll_name: "A002",
      shoot_day_uuid: "d-1",
      camera_uuid: "c-1",
      exclude: ["B"],
      tags: { A: { path_templates: ["gfx"] } },
    });
    expect(editFor(reg, OFFLOAD)).toEqual({
      jobs: reg.jobs,
      tags: reg.tags,
      copy_rows: [],
      exclude: ["B"],
      roll_name: "A002",
      shoot_day_uuid: "d-1",
    });
  });
});

describe("addJobs", () => {
  it("answers with only the jobs that are new, so the earlier ones aren't started again", async () => {
    const [old, added] = [copyJob(), copyJob({ uuid: "cj-2" })];
    const server = fakeServer((call) => ({
      status: 200,
      data:
        call.method === "GET"
          ? offloadOut({ jobs: [old] })
          : commitOut(offloadOut({ jobs: [old, added] })),
    }));
    const { jobs, tags, copy_rows, exclude } = registration();
    const done = await addJobs(ctxFor(server), "off-1", { jobs, tags, copy_rows, exclude });
    expect(done.offload.jobs).toEqual([added]);
    expect(server.calls[1].path).toBe("/api/v1/offloads/off-1/copy-jobs");
  });
});

describe("readManifestFiles", () => {
  it("lists the manifest's files with kind and clip hint", async () => {
    expect(await readManifestFiles(card().manifestPath)).toEqual([
      { path: "A/x.R3D", size: 5, kind: "video", clip: "x" },
      { path: ".DS_Store", size: 1, kind: "other" },
    ]);
  });
});
