import type { Project, WorkstationMount } from "@/api/types";
import type { MountedVolume } from "../../../shared/bridge";
import { sourceFromFolder, type OffloadSource } from "./registration";

// What an offload can be copied to: the NAS, shuttle drives and folders picked by hand.

/** One place the card can be copied to. `key` is unique in the wizard; `label` goes to the server. */
export interface DestinationChoice {
  key: string;
  label: string;
  kind: "nas" | "shuttle";
  /** Shuttles: the volume or folder on this workstation. */
  volumePath?: string;
  /** Where the project folder will be (display only; the server returns the final paths). */
  root: string;
  freeBytes?: number;
}

function uniqueLabel(label: string, used: Set<string>): string {
  let candidate = label.slice(0, 100);
  for (let n = 2; used.has(candidate); n += 1) candidate = `${label.slice(0, 95)} ${n}`;
  used.add(candidate);
  return candidate;
}

interface ChoiceInput {
  project: Project;
  source: OffloadSource;
  mounts: WorkstationMount[];
  volumes: MountedVolume[];
  folders: string[];
}

/** The NAS (when this workstation has the project's storage root mounted), shuttles, folders. */
export function destinationChoices(input: ChoiceInput): DestinationChoice[] {
  const { project, source } = input;
  const used = new Set<string>();
  const choices: DestinationChoice[] = [];
  const nas = input.mounts.find((m) => m.storage_root_key === project.storage_root_key);
  if (nas) {
    const root = `${nas.mount_path.replace(/\/+$/, "")}/${project.root_path}`;
    choices.push({ key: "nas", label: uniqueLabel("NAS", used), kind: "nas", root });
  }
  const shuttles = input.volumes.filter(
    (v) => v.kind === "shuttle" && v.mount_path !== source.path,
  );
  for (const v of shuttles) {
    choices.push({
      key: v.mount_path,
      label: uniqueLabel(v.name, used),
      kind: "shuttle",
      volumePath: v.mount_path,
      root: `${v.mount_path}/${project.code}`,
      freeBytes: v.free_bytes,
    });
  }
  for (const folder of input.folders) {
    const { name, path } = sourceFromFolder(folder);
    const label = uniqueLabel(name, used);
    choices.push({
      key: path,
      label,
      kind: "shuttle",
      volumePath: path,
      root: `${path}/${project.code}`,
    });
  }
  return choices;
}
