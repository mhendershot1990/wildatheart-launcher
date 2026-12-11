import type { Project, Uuid, WorkstationMount } from "@/api/types";
import type { MountedVolume } from "../../../shared/bridge";
import type { OffloadRegistration } from "../../../shared/copyd";

// Pure helpers behind the offload wizard: what can be copied to, and the POST /offloads body.

/** What is being offloaded: a mounted card, or any folder picked by hand. */
export interface OffloadSource {
  name: string;
  path: string;
  format?: string;
}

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

export interface RollForm {
  roll: string;
  camera: Uuid | null;
  day: Uuid | null;
  /** Keys of the chosen destinations. */
  destinations: string[];
  /** Folders added by hand as shuttle destinations. */
  folders: string[];
}

/** server/src/wah_server/schemas/rolls.py ROLL_NAME */
export const ROLL_NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;

export const sourceFromVolume = (v: MountedVolume): OffloadSource => ({
  name: v.name,
  path: v.mount_path,
  format: v.detected_format,
});

export function sourceFromFolder(path: string): OffloadSource {
  const trimmed = path.replace(/\/+$/, "");
  return { name: trimmed.slice(trimmed.lastIndexOf("/") + 1) || trimmed, path: trimmed };
}

/** A roll name the server accepts, guessed from the card or folder name. */
export function defaultRollName(source: OffloadSource): string {
  const cleaned = source.name.replace(/[^A-Za-z0-9_.-]+/g, "_").replace(/^[^A-Za-z0-9]+/, "");
  return cleaned.slice(0, 64) || "ROLL";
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

export function buildRegistration(
  project: Project,
  source: OffloadSource,
  form: RollForm,
  choices: DestinationChoice[],
  reoffload: boolean,
): OffloadRegistration {
  const chosen = choices.filter((c) => form.destinations.includes(c.key));
  const reg: OffloadRegistration = {
    project: project.uuid,
    roll_name: form.roll.trim(),
    source_root: source.path,
    volume_name: source.name,
    destinations: chosen.map((c) =>
      c.kind === "nas"
        ? { label: c.label, kind: "nas" }
        : { label: c.label, kind: "shuttle", volume_path: c.volumePath },
    ),
    reoffload,
  };
  if (form.camera) reg.camera_uuid = form.camera;
  if (form.day) reg.shoot_day_uuid = form.day;
  return reg;
}

/** Why the form can't be registered yet, or null when it can. */
export function formProblem(form: RollForm): string | null {
  if (!ROLL_NAME.test(form.roll.trim())) {
    return "Roll names use letters, digits, '_', '.' and '-' (up to 64, starting with a letter or digit).";
  }
  if (form.destinations.length === 0) return "Choose at least one destination.";
  if (form.destinations.length > 8) return "At most 8 destinations.";
  return null;
}
