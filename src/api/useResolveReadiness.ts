import { useMemo } from "react";
import { readiness, type Readiness } from "@/lib/resolveReadiness";
import { useSettings } from "./queries";
import { useResolveStatus, useStationJobs } from "./resolveQueries";
import { useThisMac } from "./thisMac";

/** undefined while the list isn't there, null when it has no match. */
function findOrNull<T>(rows: T[] | undefined, match: (row: T) => boolean): T | null | undefined {
  return rows ? (rows.find(match) ?? null) : undefined;
}

/** This Mac's Resolve checks. Undefined until the local check has answered. */
export function useResolveReadiness(): { readiness?: Readiness; refetch: () => void } {
  const local = useResolveStatus();
  const workstationId = useSettings().data?.workstationId;
  const mac = useThisMac();
  const jobs = useStationJobs(workstationId ?? "");
  const station = workstationId === "" ? null : mac.data;
  const lastClaim = findOrNull(jobs.data, (j) => j.claimed_by_workstation_uuid === workstationId);
  const result = useMemo(
    () => (local.data ? readiness(local.data, { station, lastClaim }) : undefined),
    [local.data, station, lastClaim],
  );
  const refetch = () => {
    void local.refetch();
    if (!workstationId) return;
    void mac.refetch();
    void jobs.refetch();
  };
  return { readiness: result, refetch };
}
