import { base, jobBase, withRetry, type Ctx } from "./flowContext";
import { unwrap } from "./serverClient";
import type { CopyJob, JobDetail } from "./types";

// Retrying and cancelling copy jobs, in the helper and on the server.

/** `path`: an offload's or a copy job's address. */
export async function cancelOnServer(ctx: Ctx, path: string): Promise<void> {
  const result = await ctx.server.call("POST", `${path}/cancel`);
  // 409: already cancelled/settled (e.g. the helper's job.state cancelled got there first).
  if (!result.ok && result.status !== 409) unwrap(result, "Cancelling the copy");
}

/** Unknown jobs are skipped. */
async function cancelInHelper(ctx: Ctx, jobIds: string[]): Promise<void> {
  for (const jobId of jobIds) {
    await ctx.copyd.request("cancel", { jobId }).catch((err: { code?: string }) => {
      if (err.code !== "not_found") throw err;
    });
  }
}

export async function cancelOffload(ctx: Ctx, uuid: string, jobIds: string[] = []) {
  await cancelInHelper(ctx, jobIds);
  await cancelOnServer(ctx, base(uuid));
}

export async function cancelCopyJob(ctx: Ctx, uuid: string, jobIds: string[] = []) {
  await cancelInHelper(ctx, jobIds);
  await cancelOnServer(ctx, jobBase(uuid));
}

/**
 * Retry (dev-docs/03 Resolving issues): wah-copyd `retry` re-runs only failed/unfinished files,
 * then POST /copy-jobs/{uuid}/retry opens the new destination attempt. Uploads are held meanwhile:
 * a quick retry could otherwise finish and upload its log under the old attempt.
 */
export async function retry(ctx: Ctx, copyJobUuid: string, jobId: string, label?: string) {
  return ctx.hold(async () => {
    const job = await ctx.copyd.request<JobDetail>("retry", { jobId });
    const body = label ? { destination_label: label } : {};
    const key = ctx.newKey();
    const result = await withRetry(() =>
      ctx.server.call("POST", `${jobBase(copyJobUuid)}/retry`, { body, idempotencyKey: key }),
    );
    if (!result.ok && result.status === 409 && result.error.code === "not_retryable") {
      // The retried run's log can reach the server first and settle the job (dev-docs/03 retry
      // race); then there's nothing left to retry and the settled job is the answer.
      const settled = await settledJob(ctx, copyJobUuid);
      if (settled) return { job, copyJob: settled };
    }
    return { job, copyJob: unwrap<CopyJob>(result, "Retrying the copy") };
  });
}

const SETTLED = new Set(["completed", "completed_with_warnings"]);

async function settledJob(ctx: Ctx, copyJobUuid: string): Promise<CopyJob | null> {
  const current = await ctx.server.call("GET", jobBase(copyJobUuid));
  if (!current.ok) return null;
  const job = current.data as CopyJob;
  return SETTLED.has(job.status) ? job : null;
}
