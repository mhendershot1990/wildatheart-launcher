// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import type { CommitOut, OffloadOut, ScanResult } from "../copyd/types";
import { engineHandlers } from "./handlers";
import type { EngineHolder } from "./holder";

// The offload handlers keep scans and registrations in the main process: the renderer passes
// ids, never paths or counts it could have made up.

const SCAN: ScanResult = {
  manifestPath: "/Users/x/.copyd/manifests/m1.ndjson",
  fileCount: 3,
  totalBytes: 30,
  clipCount: 1,
  isCameraCard: true,
  kinds: {},
  vendor: null,
  reelName: null,
};

const OFFLOAD: OffloadOut = {
  uuid: "o-1",
  project_uuid: "p",
  roll_uuid: "r",
  roll_name: "A001",
  status: "pending",
  source_root: "/Volumes/A001",
  copy_job_id: null,
  destinations: [],
};
const COMMIT: CommitOut = {
  offload: OFFLOAD,
  card_format: "red",
  clip_count: 1,
  files_by_plan_state: { planned: 3 },
  plan_pages: 1,
};

function setup(jobs: Record<string, { externalRef?: string }> = {}) {
  const offloads = {
    scan: vi.fn(async () => SCAN),
    register: vi.fn(async () => COMMIT),
    start: vi.fn(async (commit: CommitOut) => ({ offloadUuid: commit.offload.uuid })),
    retry: vi.fn(async () => ({})),
    cancel: vi.fn(async () => {}),
  };
  const request = vi.fn(async (cmd: string, params: { jobId: string }) => {
    if (cmd === "job" && jobs[params.jobId]) return { jobId: params.jobId, ...jobs[params.jobId] };
    throw Object.assign(new Error(`job ${params.jobId}`), { code: "not_found" });
  });
  const service = { offloads, request };
  const engine = { get: async () => service, status: vi.fn(), resumeSender: vi.fn() };
  const getOffload = vi.fn(async (uuid: string) => ({ ...OFFLOAD, uuid }));
  const handlers = engineHandlers({
    engine: engine as unknown as EngineHolder,
    agentKey: { save: vi.fn(), has: () => false },
    updater: { status: () => null, check: async () => null, relaunch: async () => ({ ok: false }) },
    getOffload,
  }) as Record<string, (...a: unknown[]) => Promise<unknown>>;
  return { handlers, offloads, getOffload };
}

const REG = {
  project: "p",
  roll_name: "A001",
  source_root: "/etc", // ignored: the scanned folder wins
  destinations: [{ label: "NAS", kind: "nas" }],
};

describe("copyd:register", () => {
  it("registers the kept scan, with the scanned folder as source, once", async () => {
    const { handlers, offloads } = setup();
    const { scanId } = (await handlers["copyd:scan"]("/Volumes/A001")) as { scanId: string };
    await handlers["copyd:register"](REG, scanId);
    expect(offloads.register).toHaveBeenCalledWith(
      expect.objectContaining({ source_root: "/Volumes/A001" }),
      SCAN,
    );
    await expect(handlers["copyd:register"](REG, scanId)).rejects.toThrow(/scan the card again/);
  });

  it("refuses a made-up scan (no manifest path or counts from the renderer)", async () => {
    const { handlers, offloads } = setup();
    const forged = { ...SCAN, manifestPath: "/Users/x/.ssh/id_ed25519" };
    await expect(handlers["copyd:register"](REG, forged)).rejects.toThrow(/scan the card again/);
    await expect(handlers["copyd:register"](REG, "nope")).rejects.toThrow(/scan the card again/);
    expect(offloads.register).not.toHaveBeenCalled();
  });
});

describe("copyd:start", () => {
  it("starts the commit kept at registration, by uuid", async () => {
    const { handlers, offloads, getOffload } = setup();
    const { scanId } = (await handlers["copyd:scan"]("/Volumes/A001")) as { scanId: string };
    await handlers["copyd:register"](REG, scanId);
    await handlers["copyd:start"]("o-1", { verifyMode: "paranoid", source: "/etc" });
    expect(offloads.start).toHaveBeenCalledWith(COMMIT, { verifyMode: "paranoid", source: "/etc" });
    expect(getOffload).not.toHaveBeenCalled();
  });

  it("falls back to the server's record, only for a pending offload", async () => {
    const { handlers, offloads, getOffload } = setup();
    await handlers["copyd:start"]("o-2");
    expect(offloads.start.mock.calls[0][0].offload).toMatchObject({
      uuid: "o-2",
      source_root: "/Volumes/A001",
    });
    getOffload.mockResolvedValueOnce({ ...OFFLOAD, uuid: "o-3", status: "copying" });
    await expect(handlers["copyd:start"]("o-3")).rejects.toThrow(/only a registered/);
  });
});

describe("copyd:retry / copyd:cancel", () => {
  it("only acts on this offload's jobs in this helper", async () => {
    const { handlers, offloads } = setup({
      mine: { externalRef: "o-1" },
      other: { externalRef: "o-9" },
    });
    await handlers["copyd:retry"]("o-1", "mine", "NAS");
    expect(offloads.retry).toHaveBeenCalledWith("o-1", "mine", "NAS");
    await expect(handlers["copyd:retry"]("o-1", "other")).rejects.toThrow(
      /isn't part of this offload/,
    );
    await expect(handlers["copyd:cancel"]("o-1", ["mine", "other"])).rejects.toThrow(/isn't part/);
    await handlers["copyd:cancel"]("o-1", ["mine"]);
    expect(offloads.cancel).toHaveBeenCalledWith("o-1", ["mine"]);
  });
});
