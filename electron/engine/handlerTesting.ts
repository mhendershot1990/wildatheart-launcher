import { vi } from "vitest";
import { commitOut, copyJob, offloadOut, registration } from "../copyd/testing";
import type { CommitOut, CopyJob, PlanLineOut, ScanResult } from "../copyd/types";
import { engineHandlers } from "./handlers";
import type { EngineHolder } from "./holder";

// The engine handlers with a fake copy service, for handlers.test.ts and checks.test.ts.

export const SCAN: ScanResult = {
  manifestPath: "/Users/x/.copyd/manifests/m1.ndjson",
  fileCount: 3,
  totalBytes: 30,
  clipCount: 1,
  isCameraCard: true,
  kinds: {},
  vendor: null,
  reelName: null,
};

export const OFFLOAD = offloadOut({
  uuid: "o-1",
  jobs: [copyJob({ offload_uuid: "o-1" }), copyJob({ uuid: "cj-2", offload_uuid: "o-1" })],
});
export const COMMIT = commitOut(OFFLOAD);

export const STAGED = {
  offload: { ...OFFLOAD, status: "registering" as const },
  pages: 1,
};

export function setup(
  jobs: Record<string, { externalRef?: string }> = {},
  opts: { scan?: ScanResult; commit?: CommitOut; plans?: Record<string, PlanLineOut[]> } = {},
) {
  const offloads = {
    scan: vi.fn(async (source: string) => (source ? (opts.scan ?? SCAN) : SCAN)),
    stage: vi.fn(async () => STAGED),
    commit: vi.fn(async () => opts.commit ?? COMMIT),
    commitStaged: vi.fn(async () => opts.commit ?? COMMIT),
    addJobs: vi.fn(async () => opts.commit ?? COMMIT),
    planPages: vi.fn(async function* (job: CopyJob) {
      yield opts.plans?.[job.uuid] ?? [];
    }),
    start: vi.fn(async (commit: CommitOut) => ({ offloadUuid: commit.offload.uuid })),
    retry: vi.fn(async () => ({})),
    cancel: vi.fn(async () => {}),
    cancelCopyJob: vi.fn(async () => {}),
    withdraw: vi.fn(async () => {}),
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

/** source_root is ignored: the scanned folder wins. */
export const REG = registration({ source_root: "/etc" });

export type Handlers = ReturnType<typeof setup>["handlers"];

export async function scanned(handlers: Handlers) {
  return ((await handlers["copyd:scan"]("/Volumes/A001")) as { scanId: string }).scanId;
}
