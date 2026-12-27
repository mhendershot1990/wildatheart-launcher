import { randomUUID } from "node:crypto";
import { frameExtensions, withFrames } from "./fileTypes";
import { base, type CopydClient, type Ctx, type OffloadStep } from "./flowContext";
import { cancelCopyJob, cancelOffload, cancelOnServer, retry } from "./jobActions";
import { planPages } from "./plan";
import { addJobs, commit, editFor, stage, update, type StagedOffload } from "./register";
import type { ServerClient } from "./serverClient";
import { start } from "./startJobs";
import type {
  CommitOut,
  CopyJob,
  JobsAdded,
  JsonObject,
  OffloadRegistration,
  ScanResult,
} from "./types";

export type { CopydClient, OffloadStep } from "./flowContext";
export type { StagedOffload } from "./register";
export type { StartedJob, StartedOffload } from "./startJobs";

// The offload flow (dev-docs/03 §1-3): scan the source with wah-copyd → register it with the
// server (POST /offloads, manifest pages, commit) → start one wah-copyd job per copy job.
// Retry/cancel map the UI's actions onto both the helper and the server.

export interface OffloadFlowDeps {
  copyd: CopydClient;
  server: ServerClient;
  /** Where plan files are written (deleted once the helper has loaded them). */
  planDir: string;
  /** Wraps retry so the spool sender doesn't upload a log before the new attempt exists. */
  holdUploads?: <T>(fn: () => Promise<T>) => Promise<T>;
  newKey?: () => string;
  onProgress?: (step: OffloadStep, detail?: JsonObject) => void;
}

export function createOffloadFlow(deps: OffloadFlowDeps) {
  const ctx: Ctx = {
    copyd: deps.copyd,
    server: deps.server,
    planDir: deps.planDir,
    newKey: deps.newKey ?? randomUUID,
    hold: deps.holdUploads ?? (<T>(fn: () => Promise<T>) => fn()),
    progress: deps.onProgress ?? (() => undefined),
  };
  return {
    async scan(source: string): Promise<ScanResult> {
      ctx.progress("scanning", { source });
      const frames = await frameExtensions(ctx.server);
      return ctx.copyd.request<ScanResult>("scan", withFrames({ source }, frames));
    },
    /** POST /offloads + manifest pages, no commit: the offload can be previewed and changed. */
    stage: (reg: OffloadRegistration, card: ScanResult) => stage(ctx, reg, card),
    /** PATCH a staged offload to match `reg`, then commit it. */
    async commitStaged(staged: StagedOffload, reg: OffloadRegistration, card: ScanResult) {
      await update(ctx, staged.offload.uuid, editFor(reg, staged.offload));
      return commit(ctx, staged, card);
    },
    commit: (staged: StagedOffload, card: ScanResult) => commit(ctx, staged, card),
    /** More copy jobs for files that still wait for one; the result lists only the new jobs. */
    addJobs: (offloadUuid: string, body: JobsAdded) => addJobs(ctx, offloadUuid, body),
    /** `overwrite`: the user confirmed replacing existing targets (see `start`). */
    start: (done: CommitOut, overwrite = false) => start(ctx, done, overwrite),
    /** One copy job's committed plan, page by page (for the target check before starting). */
    planPages: (job: CopyJob, pages: number) => planPages(ctx.server, job.uuid, pages),
    retry: (copyJobUuid: string, jobId: string, destinationLabel?: string) =>
      retry(ctx, copyJobUuid, jobId, destinationLabel),
    /** The whole offload: these helper jobs, then the offload on the server. */
    cancel: (offloadUuid: string, jobIds?: string[]) => cancelOffload(ctx, offloadUuid, jobIds),
    cancelCopyJob: (copyJobUuid: string, jobIds?: string[]) =>
      cancelCopyJob(ctx, copyJobUuid, jobIds),
    /** Takes back a registration that never started: only the jobs added, or all of it. */
    async withdraw(done: CommitOut, added: boolean) {
      if (!added) return cancelOnServer(ctx, base(done.offload.uuid));
      for (const job of done.offload.jobs) await cancelCopyJob(ctx, job.uuid);
    },
  };
}

export type OffloadFlow = ReturnType<typeof createOffloadFlow>;
