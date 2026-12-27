import { base, withRetry, type Ctx } from "./flowContext";
import { manifestPages, readNdjson } from "./ndjson";
import { refusalMessage } from "../../shared/refusals";
import { unwrap, type ApiResult } from "./serverClient";
import type {
  CommitOut,
  JobsAdded,
  OffloadEdit,
  OffloadOut,
  OffloadRegistration,
  ScanResult,
} from "./types";

// Registering a scanned card (dev-docs/03 §1-2): POST /offloads and the manifest pages make a
// `registering` offload ("staged"); PATCH changes its values until the commit; the commit builds
// the plan, or refuses with what's missing. Refusals become messages to act on
// (shared/refusals.ts).

/** A registering offload whose manifest is uploaded, and how many pages that took. */
export interface StagedOffload {
  offload: OffloadOut;
  pages: number;
}

type Failed = Extract<ApiResult, { ok: false }>;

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

/** POST /offloads + every manifest page: the offload stays `registering` until the commit. */
export async function stage(
  ctx: Ctx,
  reg: OffloadRegistration,
  card: ScanResult,
): Promise<StagedOffload> {
  ctx.progress("registering");
  const body = { ...reg, file_count: card.fileCount, bytes: card.totalBytes };
  const key = ctx.newKey();
  const created = await withRetry(() =>
    ctx.server.call("POST", "/api/v1/offloads", { body, idempotencyKey: key }),
  );
  const offload = unwrap<OffloadOut>(created, "Registering the offload");
  const pages = await uploadManifest(ctx, offload.uuid, card.manifestPath);
  return { offload, pages };
}

/** The roll's values that differ from the staged offload's (unchanged ones aren't sent). */
function rollEdit(reg: OffloadRegistration, offload: OffloadOut): Partial<OffloadEdit> {
  const edit: Partial<OffloadEdit> = {};
  if (reg.roll_name && reg.roll_name !== offload.roll_name) edit.roll_name = reg.roll_name;
  const wanted = { camera_uuid: reg.camera_uuid, shoot_day_uuid: reg.shoot_day_uuid };
  for (const key of ["camera_uuid", "shoot_day_uuid"] as const) {
    const value = wanted[key] ?? null;
    if (value !== offload[key]) edit[key] = value;
  }
  return edit;
}

/** The PATCH that makes a staged offload match `reg`. */
export function editFor(reg: OffloadRegistration, offload: OffloadOut): OffloadEdit {
  const { jobs, tags, copy_rows, exclude } = reg;
  return { jobs, tags, copy_rows, exclude, ...rollEdit(reg, offload) };
}

export async function update(ctx: Ctx, uuid: string, edit: OffloadEdit): Promise<OffloadOut> {
  const result = await ctx.server.call("PATCH", base(uuid), { body: edit });
  if (!result.ok) throw refusal(result, "Updating the offload");
  return result.data as OffloadOut;
}

export async function commit(
  ctx: Ctx,
  staged: StagedOffload,
  card: ScanResult,
): Promise<CommitOut> {
  ctx.progress("committing", { pages: staged.pages });
  const body = { pages: staged.pages, file_count: card.fileCount, bytes: card.totalBytes };
  const result = await ctx.server.call("POST", `${base(staged.offload.uuid)}/manifest/commit`, {
    body,
  });
  if (!result.ok) throw refusal(result, "Committing the manifest");
  return result.data as CommitOut;
}

/**
 * POST /offloads/{uuid}/copy-jobs. The answer keeps only the new jobs: the offload's earlier ones
 * were started already.
 */
export async function addJobs(ctx: Ctx, uuid: string, body: JobsAdded): Promise<CommitOut> {
  const before = await ctx.server.call("GET", base(uuid));
  const known = new Set(unwrap<OffloadOut>(before, "Loading the offload").jobs.map((j) => j.uuid));
  const result = await ctx.server.call("POST", `${base(uuid)}/copy-jobs`, { body });
  if (!result.ok) throw refusal(result, "Adding the copy jobs");
  const done = result.data as CommitOut;
  const jobs = done.offload.jobs.filter((job) => !known.has(job.uuid));
  return { ...done, offload: { ...done.offload, jobs } };
}

function refusal(result: Failed, what: string): Error {
  const error = new Error(refusalMessage(result.error, what)) as Error & {
    code?: string;
    status?: number;
  };
  error.code = result.error.code;
  error.status = result.status;
  return error;
}
