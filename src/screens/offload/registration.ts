import type { OffloadLayout, Project, Uuid, WorkstationMount } from "@/api/types";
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

/** Everything the wizard asks for. Values a layout doesn't use are kept but never sent. */
export interface WizardForm {
  layout: OffloadLayout;
  /** as_is: folder under the project root, "" for the root itself. */
  asIsFolder: string;
  /** rules: the roll name (as_is: the server derives one). */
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

/** "a//b/" → "a/b"; null for the project root itself. */
export function normalFolder(folder: string): string | null {
  const parts = folder
    .split("/")
    .map((p) => p.trim())
    .filter(Boolean);
  return parts.length > 0 ? parts.join("/") : null;
}

/** Why the as-is folder isn't usable (server: RelativePath), or null. */
export function folderProblem(folder: string): string | null {
  const parts = folder
    .split("/")
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.some((p) => p === ".." || p === ".")) return "The folder can't use '.' or '..'.";
  if (parts.join("/").length > 500) return "That folder name is too long.";
  return null;
}

export const MAX_EXCLUDED = 10_000;

interface RegistrationInput {
  project: Project;
  source: OffloadSource;
  form: WizardForm;
  choices: DestinationChoice[];
  reoffload: boolean;
  exclude: string[];
  /** rules only: card path → profile key ("Send to…" choices). */
  profileOverrides: Record<string, string>;
}

/** The values that decide the plan: what the preview and the registration both send. */
export function planValues(
  form: WizardForm,
  exclude: string[],
  profileOverrides: Record<string, string> = {},
) {
  if (form.layout === "as_is") {
    return { layout: form.layout, as_is_folder: normalFolder(form.asIsFolder), exclude };
  }
  const roll = form.roll.trim();
  return {
    layout: form.layout,
    roll_name: ROLL_NAME.test(roll) ? roll : undefined,
    camera_uuid: form.camera,
    shoot_day_uuid: form.day,
    exclude,
    profile_overrides: profileOverrides,
  };
}

export function buildRegistration(input: RegistrationInput): OffloadRegistration {
  const { project, source, form, choices } = input;
  const chosen = choices.filter((c) => form.destinations.includes(c.key));
  const reg: OffloadRegistration = {
    project: project.uuid,
    source_root: source.path,
    volume_name: source.name,
    destinations: chosen.map((c) =>
      c.kind === "nas"
        ? { label: c.label, kind: "nas" }
        : { label: c.label, kind: "shuttle", volume_path: c.volumePath },
    ),
    layout: form.layout,
    exclude: input.exclude,
  };
  if (form.layout === "as_is") {
    const folder = normalFolder(form.asIsFolder);
    if (folder) reg.as_is_folder = folder;
    return reg;
  }
  reg.roll_name = form.roll.trim();
  reg.profile_overrides = input.profileOverrides;
  reg.reoffload = input.reoffload;
  if (form.camera) reg.camera_uuid = form.camera;
  if (form.day) reg.shoot_day_uuid = form.day;
  return reg;
}

/** Why the roll name can't be used (rules), or null. */
export function rollProblem(form: WizardForm): string | null {
  if (form.layout === "as_is" || ROLL_NAME.test(form.roll.trim())) return null;
  return "Roll names use letters, digits, '_', '.' and '-' (up to 64, starting with a letter or digit).";
}

/** Why the destinations can't be used yet, or null. */
export function destinationProblem(form: WizardForm): string | null {
  if (form.destinations.length === 0) return "Choose at least one destination.";
  if (form.destinations.length > 8) return "At most 8 destinations.";
  return null;
}
