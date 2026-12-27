import { useEffect } from "react";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { CopydEvent, JobDetail, JobState } from "../../shared/copyd";
import { bridge } from "./client";
import { keys } from "./keys";

// The local copy engine (wah-copyd) as React state. Jobs come from `copyd.jobs()`; helper
// events then patch them in place (progress) or trigger a refetch (state changes), so progress
// is live without polling. The server's view of the same offload arrives through its own SSE.

export const SETTLED_JOB_STATES: ReadonlySet<JobState> = new Set([
  "cancelled",
  "failed",
  "completed",
]);

const REFETCH_ON = new Set(["jobState", "jobCompleted", "jobAccepted", "volumeRemoved"]);

/** The job fields one event changes, or null when the event doesn't patch a job. */
function patchFor(job: JobDetail, event: CopydEvent): Partial<JobDetail> | null {
  if (event.event === "progress") {
    return {
      bytesDone: Number(event.bytesDone ?? job.bytesDone),
      filesDone: Number(event.filesDone ?? job.filesDone),
    };
  }
  if (event.event === "jobState") return { state: event.state as JobState };
  return null;
}

/**
 * Applies one helper event to the cached job list. Progress patches in place; state changes patch
 * and refetch (for timestamps and errors); an event for a job not in the list refetches it.
 */
export function applyCopydEvent(jobs: JobDetail[] | undefined, event: CopydEvent) {
  const refetch = REFETCH_ON.has(event.event);
  const index = jobs?.findIndex((j) => j.jobId === event.jobId) ?? -1;
  if (!jobs || index < 0) return { jobs, refetch: refetch || event.event === "progress" };
  const patch = patchFor(jobs[index], event);
  if (!patch) return { jobs, refetch };
  const next = [...jobs];
  next[index] = { ...jobs[index], ...patch };
  return { jobs: next, refetch };
}

function onCopydEvent(client: QueryClient, event: CopydEvent): void {
  const current = client.getQueryData<JobDetail[]>(keys.copydJobs);
  const { jobs, refetch } = applyCopydEvent(current, event);
  if (jobs !== current) client.setQueryData(keys.copydJobs, jobs);
  if (refetch) {
    void client.invalidateQueries({ queryKey: keys.copydJobs });
    void client.invalidateQueries({ queryKey: keys.copyQueue });
  }
  // A settled job's log goes to the server via the spool sender; the server then updates the
  // offload and announces it over SSE. Refetching here as well covers a slow stream.
  if (event.event === "jobCompleted") {
    setTimeout(() => void client.invalidateQueries({ queryKey: ["offload"] }), 1_500);
    setTimeout(() => void client.invalidateQueries({ queryKey: ["offloads"] }), 1_500);
  }
}

/** Subscribes to helper events and status for as long as the app shell is mounted. */
export function useCopydLive(): void {
  const client = useQueryClient();
  useEffect(() => {
    const b = bridge();
    const offEvent = b.copyd.onEvent((event) => onCopydEvent(client, event));
    const offStatus = b.copyd.onStatus((status) => client.setQueryData(keys.copydStatus, status));
    return () => {
      offEvent();
      offStatus();
    };
  }, [client]);
}

export const useCopydStatus = () =>
  useQuery({
    queryKey: keys.copydStatus,
    queryFn: () => bridge().copyd.status(),
    refetchInterval: 10_000,
  });

export const useCopydJobs = () =>
  useQuery({
    queryKey: keys.copydJobs,
    queryFn: () => bridge().copyd.jobs(100),
    retry: false,
  });

/** The ids of the jobs waiting in this workstation's copy queue, next one first. */
export const useCopyQueue = () =>
  useQuery({ queryKey: keys.copyQueue, queryFn: () => bridge().copyd.queue(), retry: false });

/** The helper's jobs for one server copy job (externalRef), newest first. */
export function jobsFor(jobs: JobDetail[] | undefined, copyJobUuid: string): JobDetail[] {
  return (jobs ?? []).filter((j) => j.externalRef === copyJobUuid);
}

/** The newest copy (not in-place index) of a server copy job on this workstation, if any. */
export function copyJobFor(jobs: JobDetail[] | undefined, copyJobUuid: string) {
  return jobsFor(jobs, copyJobUuid).find((j) => j.mode === "offload");
}

export const isActiveJob = (job: JobDetail) => !SETTLED_JOB_STATES.has(job.state);
