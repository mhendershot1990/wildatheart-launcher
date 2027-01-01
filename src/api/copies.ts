import { useEffect } from "react";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import type { CopyRequest, ServerCopy } from "../../shared/copies";
import type { JobDetail } from "../../shared/copyd";
import { bridge } from "./client";
import { applyCopydEvent } from "./copyd";
import { keys } from "./keys";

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
