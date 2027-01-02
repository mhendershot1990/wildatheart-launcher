import { useEffect } from "react";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import type { CopyRequest, ServerCopy } from "../../shared/copies";
import type { CopydEvent, JobDetail, JobState } from "../../shared/copyd";
import { bridge } from "./client";
import { keys } from "./keys";

/** Whether the copy engine runs, and why not. */
export function useCopydStatus() {
  const client = useQueryClient();
  useEffect(
    () => bridge().copyd.onStatus((status) => client.setQueryData(keys.copydStatus, status)),
    [client],
  );
  return useQuery({
    queryKey: keys.copydStatus,
    queryFn: () => bridge().copyd.status(),
    refetchInterval: 10_000,
  });
}

/** Every copy made on this Mac, newest first. */
export const useCopies = () =>
  useQuery({ queryKey: keys.copies, queryFn: () => bridge().copies.list(), retry: 5 });

/** Per file, once a copy has ended. */
export const useCopyResult = (job: JobDetail) =>
  useQuery({
    queryKey: keys.copyResult(job.jobId, job.state),
    queryFn: () => bridge().copies.result(job.jobId),
    enabled: job.state === "completed" || job.state === "failed",
    staleTime: Infinity,
  });

export function useStartCopy() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (ask: CopyRequest) => bridge().copies.start(ask),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.copies, exact: true }),
  });
}

/** What is in a source, to decide its rows. */
export const useSourceFolders = (source: string) =>
  useQuery({
    queryKey: keys.sourceFolders(source),
    queryFn: () => bridge().copies.folders(source),
    enabled: source !== "",
    staleTime: 0,
  });

/** Where the server puts each folder; null for one that isn't filled in yet. */
export const useCopyTargets = (asks: (ServerCopy | null)[]) =>
  useQueries({
    queries: asks.map((ask, row) => ({
      queryKey: keys.copyTarget(row, ask),
      queryFn: () => bridge().copies.target(ask!),
      enabled: ask !== null,
      retry: false,
    })),
  });

export function useStartOnServer() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (asks: ServerCopy[]) => bridge().copies.startOnServer(asks),
    onSettled: () => client.invalidateQueries({ queryKey: keys.copies, exact: true }),
  });
}

/** Whether a finished copy's clips are on the server. */
export const useRegistration = (job: JobDetail) =>
  useQuery({
    queryKey: keys.registration(job.jobId),
    queryFn: () => bridge().copies.registration(job.jobId),
    enabled: job.state === "completed",
    staleTime: 0,
    refetchInterval: ({ state }) => (state.data?.state === "waiting" ? 2_000 : false),
  });

export function useRegisterAgain(jobId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => bridge().copies.registerAgain(jobId),
    onSettled: () => client.invalidateQueries({ queryKey: keys.registration(jobId) }),
  });
}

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
function applyCopydEvent(jobs: JobDetail[] | undefined, event: CopydEvent) {
  const refetch = REFETCH_ON.has(event.event);
  const index = jobs?.findIndex((j) => j.jobId === event.jobId) ?? -1;
  if (!jobs || index < 0) return { jobs, refetch: refetch || event.event === "progress" };
  const patch = patchFor(jobs[index], event);
  if (!patch) return { jobs, refetch };
  const next = [...jobs];
  next[index] = { ...jobs[index], ...patch };
  return { jobs: next, refetch };
}

/** Keeps the list up to date while files are being copied. */
export function useLiveCopies(): void {
  const client = useQueryClient();
  useEffect(
    () =>
      bridge().copyd.onEvent((event) => {
        const current = client.getQueryData<JobDetail[]>(keys.copies);
        const { jobs, refetch } = applyCopydEvent(current, event);
        if (jobs !== current) client.setQueryData(keys.copies, jobs);
        if (refetch) void client.invalidateQueries({ queryKey: keys.copies, exact: true });
      }),
    [client],
  );
}
