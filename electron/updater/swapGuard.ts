// Decides whether a staged launcher may be swapped in on this quit. A swap may bundle an older
// wah-copyd (a rollback), so it never happens while the helper has unfinished jobs (running,
// scheduled or suspended: they would resume under a different helper) or while events or uploads
// are still waiting to reach the server. If the helper can't be asked, assume it's busy: the swap
// just waits for the next quit.

export interface HelperStatus {
  activeJobs: unknown[];
  spoolPending: number;
}

export interface SwapGuardDeps {
  /** wah-copyd `status` (activeJobs, spoolPending). */
  helperStatus: () => Promise<HelperStatus>;
  /** Spool files the launcher's sender still has to deliver. */
  senderPending: () => number;
  timeoutMs?: number;
}

export interface SwapDecision {
  ok: boolean;
  reason?: string;
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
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
  if (jobs > 0) return { ok: false, reason: `${plural(jobs, "copy job")} not finished` };
  const pending = status.spoolPending + deps.senderPending();
  if (pending > 0) {
    return { ok: false, reason: `${plural(pending, "event")} not yet sent to the server` };
  }
  return { ok: true };
}
