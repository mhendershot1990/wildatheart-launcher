import type { PlanPreview, WorkstationMount } from "@/api/types";
import type { MountedVolume } from "../../../shared/bridge";
import { HAND, sourceFromFolder, type OffloadSource } from "./registration";

// What an offload can be copied to: the locations of its paths, shuttle drives and folders
// picked by hand.

/** One place a copy job can go to. `key` is unique in the wizard; `label` goes to the server. */
export interface DestinationChoice {
  key: string;
  label: string;
  kind: "locations" | "shuttle";
  /** Shuttles: the volume or folder on this workstation. */
  volumePath?: string;
  freeBytes?: number;
}

export const LOCATIONS_KEY = "locations";
/** A workflow selects it at the start by its label. */
const LOCATIONS: DestinationChoice = {
  key: LOCATIONS_KEY,
  label: "Locations",
  kind: "locations",
};

function uniqueLabel(label: string, used: Set<string>): string {
  let candidate = label.slice(0, 100);
  for (let n = 2; used.has(candidate); n += 1) candidate = `${label.slice(0, 95)} ${n}`;
  used.add(candidate);
  return candidate;
}

interface ChoiceInput {
  source: OffloadSource;
  /** Undefined: this workstation isn't known to the server, so it can't copy to locations. */
  mounts: WorkstationMount[] | undefined;
  volumes: MountedVolume[];
  folders: string[];
}

/** The locations, then shuttle drives, then folders. A mounted location is no shuttle. */
export function destinationChoices(input: ChoiceInput): DestinationChoice[] {
  const taken = new Set([input.source.path, ...(input.mounts ?? []).map((m) => m.mount_path)]);
  const drives = input.volumes
    .filter((v) => v.kind === "shuttle" && !taken.has(v.mount_path))
    .map((v) => ({ name: v.name, path: v.mount_path, freeBytes: v.free_bytes }));
  const used = new Set([LOCATIONS.label]);
  const shuttles = [...drives, ...input.folders.map(sourceFromFolder)].map(
    ({ name, path, ...rest }): DestinationChoice => ({
      key: path,
      label: uniqueLabel(name, used),
      kind: "shuttle",
      volumePath: path,
      ...rest,
    }),
  );
  return input.mounts ? [LOCATIONS, ...shuttles] : shuttles;
}

/** The locations a job's files go to, by its paths. */
export function jobLocations(preview: PlanPreview | undefined, job: string): string[] {
  const folders = preview?.folders.filter((f) => (f.workflow ?? HAND) === job) ?? [];
  return [...new Set(folders.flatMap((f) => f.location ?? []))].sort();
}

/** Those this workstation doesn't mount. */
export const unmountedFor = (preview: PlanPreview | undefined, job: string) =>
  jobLocations(preview, job).filter((label) => preview?.unmounted.includes(label));
