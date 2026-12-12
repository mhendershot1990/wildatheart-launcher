import { useMemo } from "react";
import { readiness, type Readiness } from "@/lib/resolveReadiness";
import { useSession } from "@/state/session";
import { useSettings } from "./queries";
import { useResolveStatus, useStationJobs, useWorkstations } from "./resolveQueries";

/** undefined while the list isn't there, null when it has no match. */
function findOrNull<T>(rows: T[] | undefined, match: (row: T) => boolean): T | null | undefined {
  return rows ? (rows.find(match) ?? null) : undefined;
}

/**
 * This workstation's Resolve checks (local install + server render-node facts). Undefined until
 * the local check has answered. Non-admins can't read workstations, so `render_node` is unknown.
 */
export function useResolveReadiness(): { readiness?: Readiness; refetch: () => void } {
  const local = useResolveStatus();
  const workstationId = useSettings().data?.workstationId ?? "";
  const isAdmin = useSession().info?.user.role === "admin";
  const stations = useWorkstations(isAdmin && workstationId !== "");
  const jobs = useStationJobs(workstationId);
  const station = findOrNull(stations.data, (w) => w.uuid === workstationId);
  const lastClaim = findOrNull(jobs.data, (j) => j.claimed_by_workstation_uuid === workstationId);
  const result = useMemo(
    () => (local.data ? readiness(local.data, { workstationId, station, lastClaim }) : undefined),
    [local.data, workstationId, station, lastClaim],
  );
  const refetch = () => {
    void local.refetch();
    if (isAdmin) void stations.refetch();
    if (workstationId) void jobs.refetch();
  };
  return { readiness: result, refetch };
}
