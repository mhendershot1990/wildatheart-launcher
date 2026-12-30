import type { MountedVolume } from "../../shared/bridge";
import type { WorkstationMount } from "@/api/types";

const holds = (volume: MountedVolume, folder: string) =>
  folder === volume.mount_path || folder.startsWith(`${volume.mount_path}/`);

/** A drive with one of this Mac's location folders on it is storage, not a card or shuttle. */
export function markLocations(volumes: MountedVolume[], folders: WorkstationMount[]) {
  return volumes.map((v) =>
    v.kind !== "internal" && folders.some((f) => holds(v, f.mount_path))
      ? { ...v, kind: "nas" as const }
      : v,
  );
}
