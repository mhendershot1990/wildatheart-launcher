import { randomUUID } from "node:crypto";
import fs from "node:fs";
import { frameExtensions, withFrames } from "./fileTypes";
import { base, withRetry, type CopydClient, type Ctx, type OffloadStep } from "./flowContext";
import { planPages, writePlanFile } from "./plan";
import { commit, editFor, stage, update, type StagedOffload } from "./register";
import { unwrap, type ServerClient } from "./serverClient";
import type {
  CommitOut,
  JobDetail,
  JsonObject,
  OffloadOut,
  OffloadRegistration,
  ScanResult,
  StartJobParams,
} from "./types";

export type { CopydClient, OffloadStep } from "./flowContext";
export type { StagedOffload } from "./register";

// The offload flow (dev-docs/03 §1-3): scan the card with wah-copyd → register it with the
// server (POST /offloads, manifest pages, commit) → fetch the plan into a local NDJSON file →
// startJob with planPath and externalRef = offload uuid. Retry/cancel map the UI's actions onto
// both the helper and the server. `scan` and `startJob` carry the server's frame list
// (fileTypes.ts); retry reuses the job's clips, and wah-copyd's rerun the job's stored list.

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

export interface CopyOptions {
  /** Extra algorithms besides xxh64 (always on), from the project settings. */
  hashAlgos?: string[];
  verifyMode?: "standard" | "paranoid";
  ejectSourceWhenDone?: boolean;
}

export interface StartedOffload {
  offloadUuid: string;
  planPath: string;
  copyJob: JobDetail;
  /** The in-place index job, when the plan has `in_place` clips. */
  indexJob?: JobDetail;
  /** Set when the index job could not be started (the copy still runs). */
  indexError?: string;
}

const HASH_ALGO = /^[a-z0-9]{2,16}$/;

/**
 * Only the three copy settings, checked: `options` can come from the renderer, so anything else
 * (source, destinations, planPath, mode, ...) is dropped rather than passed to startJob.
 */
export function copyOptions(options: unknown): CopyOptions {
  const o = (options ?? {}) as Record<string, unknown>;
  const out: CopyOptions = {};
  if (
    Array.isArray(o.hashAlgos) &&
    o.hashAlgos.every((a) => typeof a === "string" && HASH_ALGO.test(a))
  ) {
    out.hashAlgos = o.hashAlgos as string[];
  }
  if (o.verifyMode === "standard" || o.verifyMode === "paranoid") out.verifyMode = o.verifyMode;
  if (typeof o.ejectSourceWhenDone === "boolean") out.ejectSourceWhenDone = o.ejectSourceWhenDone;
  return out;
}

/** Destinations of the current attempt, one per label: where the copy writes. */
export function currentDestinations(offload: OffloadOut): Array<{ label: string; root: string }> {
  const latest = new Map<string, { attempt: number; root: string }>();
  for (const d of offload.destinations) {
    const seen = latest.get(d.label);
    if (!seen || d.attempt > seen.attempt) {
      latest.set(d.label, { attempt: d.attempt, root: d.absolute_destination_path });
    }
  }
  return [...latest].map(([label, d]) => ({ label, root: d.root }));
}

/** Destination roots of the current attempt, one per label. */
export const currentRoots = (offload: OffloadOut): string[] =>
  currentDestinations(offload).map((d) => d.root);

/** Stage (POST + manifest pages) and commit in one go: a card registered without a preview. */
async function register(ctx: Ctx, reg: OffloadRegistration, card: ScanResult): Promise<CommitOut> {
  return commit(ctx, await stage(ctx, reg, card), card);
}

async function cancelOnServer(ctx: Ctx, uuid: string): Promise<void> {
  const result = await ctx.server.call("POST", `${base(uuid)}/cancel`);
  // 409: already cancelled/settled (e.g. the helper's job.state cancelled got there first).
  if (!result.ok && result.status !== 409) unwrap(result, "Cancelling the offload");
}

async function startIndexJob(ctx: Ctx, params: StartJobParams): Promise<Partial<StartedOffload>> {
  const label = `${params.label} (in place)`;
  const index: StartJobParams = { ...params, mode: "index", destinations: [], label };
  delete index.overwrite; // in place: nothing is written
  try {
    return { indexJob: await ctx.copyd.request<JobDetail>("startJob", { ...index }) };
  } catch (err) {
    return { indexError: err instanceof Error ? err.message : String(err) };
  }
}

function jobParams(
  { offload }: CommitOut,
  planPath: string,
  options: CopyOptions,
  overwrite: boolean,
): StartJobParams {
  const params: StartJobParams = {
    // Options first: they may only add these three settings, never replace the fixed fields.
    ...copyOptions(options),
    source: offload.source_root,
    destinations: currentRoots(offload),
    label: offload.roll_name,
    mode: "offload",
    planPath,
    externalRef: offload.uuid,
  };
  if (overwrite) params.overwrite = true;
  return params;
}

/**
 * `overwrite` is never read from `options` (they may come from the renderer): only the engine
 * handler sets it, after `requireConfirmed` saw the user confirm a target check. Without it
 * wah-copyd refuses every file that already exists at its target.
 */
async function start(
  ctx: Ctx,
  commit: CommitOut,
  options: CopyOptions = {},
  overwrite = false,
): Promise<StartedOffload> {
  const { offload } = commit;
  ctx.progress("planning", { pages: commit.plan_pages });
  const plan = await writePlanFile(ctx.server, offload.uuid, ctx.planDir, commit.plan_pages);
  // Read once: the index job (startIndexJob) reuses these params.
  const frames = await frameExtensions(ctx.server);
  const params = withFrames(jobParams(commit, plan.planPath, options, overwrite), frames);
  ctx.progress("starting", { destinations: params.destinations?.length ?? 0 });
  try {
    const copyJob = await ctx.copyd.request<JobDetail>("startJob", { ...params });
    const inPlace = (plan.byAction.in_place ?? 0) > 0;
    const extra = inPlace ? await startIndexJob(ctx, params) : {};
    return { offloadUuid: offload.uuid, planPath: plan.planPath, copyJob, ...extra };
  } catch (err) {
    await cancelOnServer(ctx, offload.uuid).catch(() => undefined);
    throw err;
  } finally {
    fs.rmSync(plan.planPath, { force: true }); // the helper copied it into its own database
  }
}

/**
 * Retry (dev-docs/03 Resolving issues): wah-copyd `retry` re-runs only failed/unfinished files,
 * then POST /offloads/{uuid}/retry opens the new destination attempt. Uploads are held meanwhile:
 * a quick retry could otherwise finish and upload its log under the old attempt.
 */
async function retry(ctx: Ctx, offloadUuid: string, jobId: string, destinationLabel?: string) {
  return ctx.hold(async () => {
    const job = await ctx.copyd.request<JobDetail>("retry", { jobId });
    const body = destinationLabel ? { destination_label: destinationLabel } : {};
    const key = ctx.newKey();
    const result = await withRetry(() =>
      ctx.server.call("POST", `${base(offloadUuid)}/retry`, { body, idempotencyKey: key }),
    );
    if (!result.ok && result.status === 409 && result.error.code === "not_retryable") {
      // The retried run's log can reach the server first and settle the offload (dev-docs/03
      // retry race); then there's nothing left to retry and the settled offload is the answer.
      const settled = await settledOffload(ctx, offloadUuid);
      if (settled) return { job, offload: settled };
    }
    return { job, offload: unwrap<OffloadOut>(result, "Retrying the offload") };
  });
}

async function settledOffload(ctx: Ctx, offloadUuid: string): Promise<OffloadOut | null> {
  const current = await ctx.server.call("GET", base(offloadUuid));
  if (!current.ok) return null;
  const offload = current.data as OffloadOut;
  return SETTLED.has(offload.status) ? offload : null;
}

const SETTLED = new Set(["completed", "completed_with_warnings"]);

/** Cancels the helper's jobs (unknown ones are skipped), then the offload on the server. */
async function cancel(ctx: Ctx, offloadUuid: string, jobIds: string[] = []): Promise<void> {
  for (const jobId of jobIds) {
    await ctx.copyd.request("cancel", { jobId }).catch((err: { code?: string }) => {
      if (err.code !== "not_found") throw err;
    });
  }
  await cancelOnServer(ctx, offloadUuid);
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
  const scan = async (source: string): Promise<ScanResult> => {
    ctx.progress("scanning", { source });
    const frames = await frameExtensions(ctx.server);
    return ctx.copyd.request<ScanResult>("scan", withFrames({ source }, frames));
  };
  return {
    scan,
    register: (reg: OffloadRegistration, card: ScanResult) => register(ctx, reg, card),
    /** POST /offloads + manifest pages, no commit: the offload can be previewed and changed. */
    stage: (reg: OffloadRegistration, card: ScanResult) => stage(ctx, reg, card),
    /** PATCH a staged offload to match `reg`, then commit it. */
    async commitStaged(staged: StagedOffload, reg: OffloadRegistration, card: ScanResult) {
      await update(ctx, staged.offload.uuid, editFor(reg, staged.offload));
      return commit(ctx, staged, card);
    },
    commit: (staged: StagedOffload, card: ScanResult) => commit(ctx, staged, card),
    /** `overwrite`: the user confirmed replacing existing targets (see `start`). */
    start: (commit: CommitOut, options?: CopyOptions, overwrite?: boolean) =>
      start(ctx, commit, options, overwrite),
    /** The committed plan, page by page (for the target check before starting). */
    planPages: (commit: CommitOut) => planPages(ctx.server, commit.offload.uuid, commit.plan_pages),
    /** Scan, register and start in one go. */
    async offloadCard(reg: OffloadRegistration, options?: CopyOptions) {
      const card = await scan(reg.source_root);
      const commit = await register(ctx, reg, card);
      return { scan: card, commit, started: await start(ctx, commit, options) };
    },
    retry: (offloadUuid: string, jobId: string, destinationLabel?: string) =>
      retry(ctx, offloadUuid, jobId, destinationLabel),
    cancel: (offloadUuid: string, jobIds?: string[]) => cancel(ctx, offloadUuid, jobIds),
  };
}

export type OffloadFlow = ReturnType<typeof createOffloadFlow>;
