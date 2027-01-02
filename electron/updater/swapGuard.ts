// Decides whether a staged launcher may be swapped in on this quit. A swap may bundle an older
// wah-copyd (a rollback), so it never happens while the helper has unfinished jobs (running,
// scheduled or suspended: they would resume under a different helper). If the helper can't be
// asked, assume it's busy: the swap just waits for the next quit.

import type { SwapDecision } from "../../shared/copyd";

export interface HelperStatus {
  activeJobs: unknown[];
}

export interface SwapGuardDeps {
  /** wah-copyd `status` (activeJobs). */
  helperStatus: () => Promise<HelperStatus>;
  timeoutMs?: number;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no answer within ${ms} ms`)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(err instanceof Error ? err : new Error(String(err)));
      },
    );
  });
}

export async function canSwapNow(deps: SwapGuardDeps): Promise<SwapDecision> {
  let status: HelperStatus;
  try {
    status = await withTimeout(deps.helperStatus(), deps.timeoutMs ?? 5_000);
  } catch (err) {
    return { ok: false, reason: `couldn't check the copy helper (${(err as Error).message})` };
  }
  const jobs = status.activeJobs.length;
  if (jobs === 0) return { ok: true };
  return { ok: false, reason: `${jobs} ${jobs === 1 ? "copy" : "copies"} not finished` };
}
