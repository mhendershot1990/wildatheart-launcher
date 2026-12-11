import { useMemo } from "react";
import { useCameras, useRolls, useShootDays } from "./queries";
import type { Camera, Roll, ShootDay, Uuid } from "./types";

export interface Lookups {
  roll: (uuid: Uuid | null) => Roll | undefined;
  camera: (uuid: Uuid | null) => Camera | undefined;
  day: (uuid: Uuid | null) => ShootDay | undefined;
}

function byUuid<T extends { uuid: Uuid }>(rows: T[] | undefined) {
  const map = new Map((rows ?? []).map((r) => [r.uuid, r]));
  return (uuid: Uuid | null) => (uuid ? map.get(uuid) : undefined);
}

/** Rolls, cameras and shoot days of a project, keyed by uuid, for showing names in lists. */
export function useLookups(projectId: string): Lookups {
  const rolls = useRolls(projectId).data;
  const cameras = useCameras(projectId).data;
  const days = useShootDays(projectId).data;
  return useMemo(
    () => ({ roll: byUuid(rolls), camera: byUuid(cameras), day: byUuid(days) }),
    [rolls, cameras, days],
  );
}
