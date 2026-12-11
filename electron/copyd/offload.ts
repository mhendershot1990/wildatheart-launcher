import { randomUUID } from "node:crypto";
import fs from "node:fs";
import { manifestPages, readNdjson } from "./ndjson";
import { writePlanFile } from "./plan";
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

// The offload flow (dev-docs/03 §1-3): scan the card with wah-copyd → register it with the
// server (POST /offloads, manifest pages, commit) → fetch the plan into a local NDJSON file →
// startJob with planPath and externalRef = offload uuid. Retry/cancel map the UI's actions onto
// both the helper and the server.

export interface CopydClient {
  request<T = JsonObject>(cmd: string, params?: JsonObject, timeoutMs?: number): Promise<T>;
}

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

export type OffloadStep =
  "scanning" | "registering" | "manifest" | "committing" | "planning" | "starting";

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

const PAGE_ATTEMPTS = 3;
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

async function withRetry<T extends { ok: boolean; status: number }>(fn: () => Promise<T>) {
  let result = await fn();
  for (let attempt = 1; attempt < PAGE_ATTEMPTS && !result.ok; attempt += 1) {
    if (result.status !== 0 && result.status < 500) break; // a 4xx won't improve
    await new Promise((resolve) => setTimeout(resolve, 500 * attempt));
    result = await fn();
  }
  return result;
}

/** Destination roots of the current attempt, one per label. */
export function currentRoots(offload: OffloadOut): string[] {
  const latest = new Map<string, { attempt: number; root: string }>();
  for (const d of offload.destinations) {
    const seen = latest.get(d.label);
    if (!seen || d.attempt > seen.attempt) {
      latest.set(d.label, { attempt: d.attempt, root: d.absolute_destination_path });
    }
  }
  return [...latest.values()].map((d) => d.root);
}

interface Ctx {
  copyd: CopydClient;
  server: ServerClient;
  planDir: string;
  newKey: () => string;
  hold: <T>(fn: () => Promise<T>) => Promise<T>;
  progress: (step: OffloadStep, detail?: JsonObject) => void;
}

const base = (uuid: string) => `/api/v1/offloads/${uuid}`;

async function uploadManifest(ctx: Ctx, uuid: string, manifestPath: string): Promise<number> {
  let page = 0;
  for await (const lines of manifestPages(readNdjson(manifestPath))) {
    page += 1;
    const body = { page, lines };
    const result = await withRetry(() =>
      ctx.server.call("POST", `${base(uuid)}/manifest`, { body }),
    );
    unwrap(result, `Uploading manifest page ${page}`);
    ctx.progress("manifest", { page, files: lines.length });
  }
  return page;
}

async function register(ctx: Ctx, reg: OffloadRegistration, card: ScanResult): Promise<CommitOut> {
  ctx.progress("registering");
  const body = { ...reg, file_count: card.fileCount, bytes: card.totalBytes };
  const key = ctx.newKey();
  const created = await withRetry(() =>
    ctx.server.call("POST", "/api/v1/offloads", { body, idempotencyKey: key }),
  );
  const offload = unwrap<OffloadOut>(created, "Registering the offload");
  const pages = await uploadManifest(ctx, offload.uuid, card.manifestPath);
  ctx.progress("committing", { pages });
  const commitBody = { pages, file_count: card.fileCount, bytes: card.totalBytes };
  const committed = await ctx.server.call("POST", `${base(offload.uuid)}/manifest/commit`, {
    body: commitBody,
  });
  return unwrap<CommitOut>(committed, "Committing the manifest");
}

async function cancelOnServer(ctx: Ctx, uuid: string): Promise<void> {
  const result = await ctx.server.call("POST", `${base(uuid)}/cancel`);
  // 409: already cancelled/settled (e.g. the helper's job.state cancelled got there first).
  if (!result.ok && result.status !== 409) unwrap(result, "Cancelling the offload");
}

async function startIndexJob(ctx: Ctx, params: StartJobParams): Promise<Partial<StartedOffload>> {
  const label = `${params.label} (in place)`;
  const index = { ...params, mode: "index" as const, destinations: [], label };
  try {
    return { indexJob: await ctx.copyd.request<JobDetail>("startJob", { ...index }) };
  } catch (err) {
    return { indexError: err instanceof Error ? err.message : String(err) };
  }
}

async function start(
  ctx: Ctx,
  commit: CommitOut,
  options: CopyOptions = {},
): Promise<StartedOffload> {
  const { offload } = commit;
  ctx.progress("planning", { pages: commit.plan_pages });
  const plan = await writePlanFile(ctx.server, offload.uuid, ctx.planDir, commit.plan_pages);
  const params: StartJobParams = {
    // Options first: they may only add these three settings, never replace the fixed fields.
    ...copyOptions(options),
    source: offload.source_root,
    destinations: currentRoots(offload),
    label: offload.roll_name,
    mode: "offload",
    planPath: plan.planPath,
    externalRef: offload.uuid,
  };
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
  const scan = (source: string): Promise<ScanResult> => {
    ctx.progress("scanning", { source });
    return ctx.copyd.request<ScanResult>("scan", { source });
  };
  return {
    scan,
    register: (reg: OffloadRegistration, card: ScanResult) => register(ctx, reg, card),
    start: (commit: CommitOut, options?: CopyOptions) => start(ctx, commit, options),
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
