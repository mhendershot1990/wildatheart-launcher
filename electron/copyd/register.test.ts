// @vitest-environment node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Ctx } from "./flowContext";
import { readManifestFiles } from "./ndjson";
import { toPlanFileLine } from "./plan";
import { commit, editFor, refusalMessage, stage, update } from "./register";
import { fakeServer } from "./testing";
import type { OffloadOut, ScanResult } from "./types";

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "copyd-register-"));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const OFFLOAD: OffloadOut = {
  uuid: "off-1",
  project_uuid: "p",
  roll_uuid: "r",
  roll_name: "A001",
  status: "registering",
  source_root: "/Volumes/A001",
  copy_job_id: null,
  destinations: [],
  camera_uuid: "c-1",
  shoot_day_uuid: null,
};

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
    const reg = {
      project: "p",
      layout: "as_is" as const,
      source_root: "/Volumes/A001",
      destinations: [],
    };
    const staged = await stage(ctx, reg, card());
    expect(staged).toEqual({ offload: OFFLOAD, pages: 1 });
    expect(server.calls[0].body).toMatchObject({ layout: "as_is", file_count: 2, bytes: 6 });
    await update(ctx, "off-1", { exclude: ["A"] });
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
      message:
        "The project's folder rules still need: Camera, Shoot day. Fill them in, then start again.",
    });
  });
});

describe("refusalMessage", () => {
  it("names the conflicting and unknown paths", () => {
    const paths = ["a", "b", "c", "d"];
    expect(
      refusalMessage({ code: "plan_target_conflict", message: "", details: { paths } }, "x"),
    ).toBe(
      "4 file(s) would land where another roll's files already are (a, b, c and 1 more). Deselect them, or change the roll, camera or day.",
    );
    expect(
      refusalMessage(
        { code: "unknown_excluded_path", message: "", details: { paths: ["z"] } },
        "x",
      ),
    ).toMatch(/\(z\)/);
    expect(
      refusalMessage(
        { code: "invalid_override_profile", message: "", details: { profiles: ["old"] } },
        "x",
      ),
    ).toMatch(/\(old\)/);
    expect(refusalMessage({ code: "roll_name_taken", message: "Roll A exists." }, "Updating")).toBe(
      "Updating: Roll A exists.",
    );
  });
});

describe("editFor", () => {
  it("re-sends the Send to choices with the exclusions, and none for as-is", () => {
    const reg = {
      project: "p",
      source_root: "/",
      destinations: [],
      exclude: ["B"],
      profile_overrides: { "A/x.R3D": "graded" },
    };
    expect(editFor(reg, OFFLOAD)).toMatchObject({
      exclude: ["B"],
      profile_overrides: { "A/x.R3D": "graded" },
    });
    const asIs = { ...reg, layout: "as_is" as const };
    expect(editFor(asIs, OFFLOAD).profile_overrides).toEqual({});
  });

  it("sends layout, folder and exclusions, and only the roll values that changed", () => {
    const reg = {
      project: "p",
      roll_name: "A002",
      camera_uuid: "c-1",
      shoot_day_uuid: "d-1",
      source_root: "/",
      destinations: [],
    };
    expect(editFor(reg, OFFLOAD)).toEqual({
      layout: "rules",
      as_is_folder: null,
      exclude: [],
      profile_overrides: {},
      roll_name: "A002",
      shoot_day_uuid: "d-1",
    });
    const asIs = {
      project: "p",
      layout: "as_is" as const,
      as_is_folder: "X",
      source_root: "/",
      destinations: [],
    };
    expect(editFor(asIs, OFFLOAD)).toEqual({
      layout: "as_is",
      as_is_folder: "X",
      exclude: [],
      profile_overrides: {},
      camera_uuid: null,
    });
  });
});

describe("manifest and plan lines", () => {
  it("lists the manifest's files with kind and clip hint", async () => {
    expect(await readManifestFiles(card().manifestPath)).toEqual([
      { path: "A/x.R3D", size: 5, kind: "video", clip: "x" },
      { path: ".DS_Store", size: 1, kind: "other" },
    ]);
  });

  it("writes an as-is line into the project root as just its path (the helper copies to <root>/<path>)", () => {
    const line = {
      path: "A/x.exr",
      clip: null,
      action: "copy" as const,
      asset_type: "ocf",
      target_folder: "",
    };
    expect(toPlanFileLine(line)).toEqual({ path: "A/x.exr", action: "copy", assetType: "ocf" });
  });
});
