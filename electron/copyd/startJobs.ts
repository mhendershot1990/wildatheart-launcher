import fs from "node:fs";
import { frameExtensions, withFrames } from "./fileTypes";
import { jobBase, type Ctx } from "./flowContext";
import { cancelOnServer } from "./jobActions";
import { writePlanFile } from "./plan";
import type { CommitOut, CopyJob, JobDetail, StartJobParams } from "./types";

// Starting a registered offload: one wah-copyd job per copy job, with its own plan file and
// externalRef = the copy job's uuid. wah-copyd queues them and runs one at a time.

/** One copy job as started: its wah-copyd job, or why it didn't start. */
export interface StartedJob {
  copyJobUuid: string;
  label: string;
  copyJob?: JobDetail;
  /** The in-place index job, when the plan has `in_place` files. */
  indexJob?: JobDetail;
  /** Set when the index job could not be started (the copy still runs). */
  indexError?: string;
  error?: string;
}

export interface StartedOffload {
  offloadUuid: string;
  jobs: StartedJob[];
}

/** Destinations of the current attempt, one per label: where the copy writes. */
export function currentDestinations(job: CopyJob): Array<{ label: string; root: string }> {
  const latest = new Map<string, { attempt: number; root: string }>();
  for (const d of job.destinations) {
    const seen = latest.get(d.label);
    if (!seen || d.attempt > seen.attempt) {
      latest.set(d.label, { attempt: d.attempt, root: d.absolute_destination_path });
    }
  }
  return [...latest].map(([label, d]) => ({ label, root: d.root }));
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

async function startIndexJob(ctx: Ctx, params: StartJobParams): Promise<Partial<StartedJob>> {
  const label = `${params.label} (in place)`;
  const index: StartJobParams = { ...params, mode: "index", destinations: [], label };
  delete index.overwrite; // in place: nothing is written
  try {
    return { indexJob: await ctx.copyd.request<JobDetail>("startJob", { ...index }) };
  } catch (err) {
    return { indexError: message(err) };
  }
}

function jobParams(done: CommitOut, job: CopyJob, planPath: string, overwrite: boolean) {
  const { offload } = done;
  const params: StartJobParams = {
    ...job.copyd_options,
    source: offload.source_root,
    destinations: currentDestinations(job).map((d) => d.root),
    label: job.workflow ? `${offload.roll_name} ${job.label}` : offload.roll_name,
    mode: "offload",
    planPath,
    externalRef: job.uuid,
  };
  if (overwrite) params.overwrite = true;
  return params;
}

async function startJob(ctx: Ctx, done: CommitOut, job: CopyJob, how: How): Promise<StartedJob> {
  const plan = await writePlanFile(ctx.server, job.uuid, ctx.planDir, done.plan_pages);
  const params = withFrames(jobParams(done, job, plan.planPath, how.overwrite), how.frames);
  try {
    const copyJob = await ctx.copyd.request<JobDetail>("startJob", { ...params });
    const extra = plan.byAction.in_place ? await startIndexJob(ctx, params) : {};
    return { copyJobUuid: job.uuid, label: job.label, copyJob, ...extra };
  } finally {
    fs.rmSync(plan.planPath, { force: true }); // the helper copied it into its own database
  }
}

interface How {
  overwrite: boolean;
  /** The server's frame list, read once for every job. */
  frames: string[] | undefined;
}

/**
 * A job that can't start is cancelled on the server, so its files wait for another one; the
 * others still start. `overwrite` is set only after the user confirmed a target check: without
 * it wah-copyd refuses every file that already exists at its target.
 */
export async function start(ctx: Ctx, done: CommitOut, overwrite: boolean) {
  const how: How = { overwrite, frames: await frameExtensions(ctx.server) };
  const jobs: StartedJob[] = [];
  let firstError: unknown;
  for (const job of done.offload.jobs) {
    ctx.progress("starting", { job: job.label });
    try {
      jobs.push(await startJob(ctx, done, job, how));
    } catch (err) {
      await cancelOnServer(ctx, jobBase(job.uuid)).catch(() => undefined);
      firstError ??= err;
      jobs.push({ copyJobUuid: job.uuid, label: job.label, error: message(err) });
    }
  }
  if (firstError && jobs.every((job) => job.error)) throw firstError;
  const started: StartedOffload = { offloadUuid: done.offload.uuid, jobs };
  return started;
}
