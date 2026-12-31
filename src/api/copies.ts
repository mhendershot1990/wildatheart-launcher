import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { CopyRequest } from "../../shared/copies";
import type { JobDetail } from "../../shared/copyd";
import { bridge } from "./client";
import { applyCopydEvent } from "./copyd";
import { keys } from "./keys";

/** Every copy made on this Mac without the server, newest first. */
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
