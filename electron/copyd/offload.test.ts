// @vitest-environment node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { logPages, manifestPages, readNdjson } from "./ndjson";
import { createOffloadFlow, currentRoots } from "./offload";
import { fakeServer, type RecordedCall } from "./testing";
import type { CommitOut, OffloadOut } from "./types";

let dir: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "copyd-offload-"));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

function writeNdjson(name: string, lines: object[]): string {
  const file = path.join(dir, name);
  fs.writeFileSync(file, lines.map((l) => JSON.stringify(l)).join("\n") + "\n");
  return file;
}

async function collect<T>(gen: AsyncIterable<T>): Promise<T[]> {
  const out: T[] = [];
  for await (const item of gen) out.push(item);
  return out;
}

const OFFLOAD: OffloadOut = {
  uuid: "off-1",
  project_uuid: "p",
  roll_uuid: "r",
  roll_name: "A001",
  status: "pending",
  source_root: "/Volumes/A001",
  copy_job_id: null,
  destinations: [
    dest("NAS", "/Volumes/WAH-RAID/WAH-7", 1),
    dest("Shuttle 1", "/Volumes/SHUTTLE1/WAH-7", 1),
    dest("Shuttle 1", "/Volumes/SHUTTLE1/WAH-7-retry", 2),
  ],
};

function dest(label: string, root: string, attempt: number) {
  return {
    label,
    destination_path: "x",
    absolute_destination_path: root,
    attempt,
    state: null,
    copy_destination_id: null,
  };
}

describe("ndjson paging", () => {
  it("keeps header on the first page and the summary on the last", async () => {
    const file = writeNdjson("log.ndjson", [
      { schema: "wah-transfer-log/1" },
      ...[1, 2, 3, 4].map((n) => ({ path: `f${n}`, size: n })),
      { summary: { files: 4 } },
    ]);
    const pages = await collect(logPages(readNdjson(file), { maxLines: 2 }));
    expect(pages.map((p) => p.length)).toEqual([3, 3]);
    expect(pages[0][0]).toHaveProperty("schema");
    expect(pages[1][2]).toHaveProperty("summary");
  });

  it("strips header/summary and extra keys from manifest pages", async () => {
    const file = writeNdjson("m.ndjson", [
      { schema: "wah-manifest/1", root: "/Volumes/A001" },
      { path: "a.R3D", size: 10, mtime: "2026-01-01T00:00:00.000Z", kind: "video", clip: "A" },
      { path: "b.RMD", size: 1, kind: "sidecar" },
      { path: "c.WAV", size: 2 },
      { summary: { files: 3 } },
    ]);
    const pages = await collect(manifestPages(readNdjson(file), 2));
    expect(pages).toEqual([
      [
        { path: "a.R3D", size: 10, mtime: "2026-01-01T00:00:00.000Z" },
        { path: "b.RMD", size: 1 },
      ],
      [{ path: "c.WAV", size: 2 }],
    ]);
  });
});

describe("currentRoots", () => {
  it("uses the latest attempt per destination label", () => {
    expect(currentRoots(OFFLOAD)).toEqual([
      "/Volumes/WAH-RAID/WAH-7",
      "/Volumes/SHUTTLE1/WAH-7-retry",
    ]);
  });
});

function planServer(extra: (call: RecordedCall) => { status: number; data?: unknown } | null) {
  return fakeServer((call) => {
    const handled = extra(call);
    if (handled) return handled;
    if (call.path === "/api/v1/offloads") return { status: 201, data: OFFLOAD };
    if (call.path.endsWith("/manifest")) return { status: 200, data: { staged: 1 } };
    if (call.path.endsWith("/manifest/commit")) return { status: 200, data: COMMIT };
    if (call.path.endsWith("/plan")) return { status: 200, data: PLAN[Number(call.query?.page)] };
    if (call.path.endsWith("/cancel")) return { status: 200, data: OFFLOAD };
    return { status: 404 };
  });
}

const COMMIT: CommitOut = {
  offload: OFFLOAD,
  card_format: "red",
  clip_count: 2,
  files_by_plan_state: { planned: 2, in_place: 1 },
  plan_pages: 2,
};

const PLAN: Record<number, unknown> = {
  1: {
    page: 1,
    pages: 2,
    lines: [
      { path: "a.R3D", clip: "A", action: "copy", asset_type: "ocf", target_folder: "Footage/A" },
      { path: "DCIM/x.JPG", clip: "x", action: "skip", asset_type: "ocf", target_folder: null },
    ],
  },
  2: {
    page: 2,
    pages: 2,
    lines: [
      { path: "big.mov", clip: "b", action: "in_place", asset_type: "ocf", target_folder: null },
    ],
  },
};

function fakeCopyd(handler: (cmd: string, params: Record<string, unknown>) => unknown) {
  const calls: Array<{ cmd: string; params: Record<string, unknown> }> = [];
  return {
    calls,
    request: vi.fn(async (cmd: string, params: Record<string, unknown> = {}) => {
      calls.push({ cmd, params });
      if (cmd === "startJob") {
        // the helper reads the plan during startJob: capture it before the flow deletes it
        params.planLines = fs.readFileSync(String(params.planPath), "utf8").trim().split("\n");
      }
      return handler(cmd, params);
    }) as never,
  };
}

const SCAN = {
  manifestPath: "",
  fileCount: 3,
  totalBytes: 13,
  clipCount: 2,
  isCameraCard: true,
  kinds: {},
  vendor: "red",
  reelName: "A001",
};

describe("offload flow", () => {
  it("scans, registers in pages, writes the plan and starts copy + index jobs", async () => {
    const manifest = writeNdjson("m.ndjson", [
      { schema: "wah-manifest/1" },
      { path: "a.R3D", size: 10 },
      { path: "DCIM/x.JPG", size: 1 },
      { path: "big.mov", size: 2 },
      { summary: { files: 3 } },
    ]);
    const server = planServer(() => null);
    const copyd = fakeCopyd((cmd, p) =>
      cmd === "scan" ? { ...SCAN, manifestPath: manifest } : { jobId: `J-${p.mode}` },
    );
    const flow = createOffloadFlow({ copyd, server, planDir: dir, newKey: () => "key-1" });
    const reg = {
      project: "p",
      roll_name: "A001",
      source_root: "/Volumes/A001",
      destinations: [{ label: "NAS", kind: "nas" as const }],
    };
    const { started } = await flow.offloadCard(reg, { verifyMode: "paranoid" });

    const [create, page, commit] = server.calls.filter((c) => c.path !== "/api/v1/file-types");
    expect(create).toMatchObject({ idempotencyKey: "key-1", body: { file_count: 3, bytes: 13 } });
    expect(page.body).toEqual({
      page: 1,
      lines: [
        { path: "a.R3D", size: 10 },
        { path: "DCIM/x.JPG", size: 1 },
        { path: "big.mov", size: 2 },
      ],
    });
    expect(commit.body).toEqual({ pages: 1, file_count: 3, bytes: 13 });

    const [, copy, index] = copyd.calls;
    expect(copy.params).toMatchObject({
      source: "/Volumes/A001",
      destinations: ["/Volumes/WAH-RAID/WAH-7", "/Volumes/SHUTTLE1/WAH-7-retry"],
      label: "A001",
      mode: "offload",
      externalRef: "off-1",
      verifyMode: "paranoid",
    });
    expect((copy.params.planLines as string[]).map((l) => JSON.parse(l))).toEqual([
      { path: "a.R3D", action: "copy", assetType: "ocf", targetFolder: "Footage/A", clip: "A" },
      { path: "DCIM/x.JPG", action: "skip", assetType: "ocf", clip: "x" },
      { path: "big.mov", action: "in_place", assetType: "ocf", clip: "b" },
    ]);
    expect(index.params).toMatchObject({ mode: "index", destinations: [], externalRef: "off-1" });
    expect(started.copyJob.jobId).toBe("J-offload");
    expect(started.indexJob?.jobId).toBe("J-index");
    expect(fs.existsSync(started.planPath)).toBe(false);
  });

  it("cancels the offload on the server when startJob fails", async () => {
    const server = planServer(() => null);
    const copyd = fakeCopyd(() => {
      throw Object.assign(new Error("source folder missing"), { code: "not_found" });
    });
    const flow = createOffloadFlow({ copyd, server, planDir: dir });
    await expect(flow.start(COMMIT)).rejects.toThrow("source folder missing");
    expect(server.calls.at(-1)?.path).toBe("/api/v1/offloads/off-1/cancel");
  });
});

describe("offload flow options", () => {
  it("lets options add copy settings but never override the server's source or destinations", async () => {
    const server = planServer(() => null);
    const copyd = fakeCopyd(() => ({ jobId: "J" }));
    const flow = createOffloadFlow({ copyd, server, planDir: dir });
    const hostile = {
      source: "/etc",
      destinations: ["/tmp/evil"],
      planPath: "/tmp/plan",
      mode: "index",
      externalRef: "other",
      hashAlgos: ["md5", "../x"],
      verifyMode: "paranoid",
      ejectSourceWhenDone: true,
    };
    await flow.start(COMMIT, hostile as never);
    const copy = copyd.calls.find((c) => c.cmd === "startJob")!.params;
    expect(copy).toMatchObject({
      source: "/Volumes/A001",
      destinations: ["/Volumes/WAH-RAID/WAH-7", "/Volumes/SHUTTLE1/WAH-7-retry"],
      mode: "offload",
      externalRef: "off-1",
      verifyMode: "paranoid",
      planPath: path.join(dir, "off-1.plan.ndjson"),
    });
    expect(copy).not.toHaveProperty("hashAlgos"); // one bad algorithm drops the list
  });
});

describe("offload flow errors and actions", () => {
  it("surfaces a server refusal with its code", async () => {
    const server = planServer((call) =>
      call.path === "/api/v1/offloads"
        ? { status: 409, data: { error: { code: "roll_already_offloaded", message: "A001" } } }
        : null,
    );
    const flow = createOffloadFlow({ copyd: fakeCopyd(() => ({})), server, planDir: dir });
    const reg = { project: "p", roll_name: "A001", source_root: "/V", destinations: [] };
    await expect(flow.register(reg, SCAN)).rejects.toMatchObject({
      code: "roll_already_offloaded",
      status: 409,
    });
  });

  it("retries in the helper, then opens a new attempt, with uploads held", async () => {
    const server = planServer((call) =>
      call.path.endsWith("/retry") ? { status: 200, data: OFFLOAD } : null,
    );
    const copyd = fakeCopyd(() => ({ jobId: "J", state: "running" }));
    const holdUploads = vi.fn((fn: () => Promise<unknown>) => fn()) as never;
    const flow = createOffloadFlow({ copyd, server, planDir: dir, holdUploads, newKey: () => "k" });
    await flow.retry("off-1", "J", "Shuttle 1");
    expect(holdUploads).toHaveBeenCalledOnce();
    expect(copyd.calls).toEqual([{ cmd: "retry", params: { jobId: "J" } }]);
    expect(server.calls[0]).toMatchObject({
      path: "/api/v1/offloads/off-1/retry",
      body: { destination_label: "Shuttle 1" },
      idempotencyKey: "k",
    });
  });

  it("treats not_retryable as success when the retried run already settled the offload", async () => {
    const server = planServer((call) => {
      if (call.path.endsWith("/retry"))
        return { status: 409, data: { error: { code: "not_retryable", message: "" } } };
      if (call.method === "GET" && call.path === "/api/v1/offloads/off-1")
        return { status: 200, data: { ...OFFLOAD, status: "completed" } };
      return null;
    });
    const copyd = fakeCopyd(() => ({ jobId: "J", state: "completed" }));
    const flow = createOffloadFlow({ copyd, server, planDir: dir, newKey: () => "k" });
    const { offload } = await flow.retry("off-1", "J");
    expect(offload.status).toBe("completed");
  });

  it("still fails not_retryable when the offload isn't settled", async () => {
    const server = planServer((call) => {
      if (call.path.endsWith("/retry"))
        return { status: 409, data: { error: { code: "not_retryable", message: "" } } };
      if (call.method === "GET") return { status: 200, data: { ...OFFLOAD, status: "canceled" } };
      return null;
    });
    const copyd = fakeCopyd(() => ({ jobId: "J", state: "running" }));
    const flow = createOffloadFlow({ copyd, server, planDir: dir, newKey: () => "k" });
    await expect(flow.retry("off-1", "J")).rejects.toMatchObject({ code: "not_retryable" });
  });

  it("cancel skips unknown jobs and tolerates an already-cancelled offload", async () => {
    const server = planServer((call) =>
      call.path.endsWith("/cancel")
        ? { status: 409, data: { error: { code: "x", message: "" } } }
        : null,
    );
    const copyd = fakeCopyd(() => {
      throw Object.assign(new Error("job J"), { code: "not_found" });
    });
    const flow = createOffloadFlow({ copyd, server, planDir: dir });
    await expect(flow.cancel("off-1", ["J"])).resolves.toBeUndefined();
  });
});
