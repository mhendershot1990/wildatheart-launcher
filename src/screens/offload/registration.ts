import type {
  CopyRow,
  ExtraChecksum,
  Offload,
  PlanPreview,
  PlanPreviewRequest,
  PreviewJob,
  Project,
  Uuid,
  VerifyMode,
  Workflow,
} from "@/api/types";
import type { MountedVolume } from "../../../shared/bridge";
import type {
  CopyJobRequest,
  OffloadDestinationRequest,
  OffloadRegistration,
} from "../../../shared/copyd";
import { EMPTY_CHOICES, hasSync, sendOptions, type SendChoices } from "../transcode/jobForm";
import type { DestinationChoice } from "./destinations";
import { handPlaced, type Tags } from "./tagging";

// Pure helpers behind the offload wizard: what it asks for, and the bodies it sends.

/** What is being offloaded: a card, a drive, or any folder picked by hand. */
export interface OffloadSource {
  name: string;
  path: string;
  format?: string;
  /** Set to copy the files of this offload that still wait for a copy job. */
  offload?: Offload;
}

/** Where one copy job goes and how it is checked. */
export interface JobSettings {
  /** Keys of the chosen destinations. */
  destinations: string[];
  /** A path of its own for a shuttle drive, by destination key. */
  drivePaths: Record<string, string>;
  verify: VerifyMode;
  checksums: ExtraChecksum[];
  /** A Full workflow's Resolve part; null: only copy. */
  resolve: SendChoices | null;
}

/** The job of files placed by hand; a workflow's job goes by the workflow's uuid. */
export const HAND = "hand";

export interface WizardForm {
  roll: string;
  camera: Uuid | null;
  day: Uuid | null;
  tags: Tags;
  /** The paths picked per asset type. */
  copyRows: CopyRow[];
  /** Keys (PlanItem.key) of the rows left out of the copy. */
  skipped: ReadonlySet<string>;
  /** Picked workflows, each its own copy job. None is fine. */
  workflows: Uuid[];
  /** Settings the user changed, by job. */
  jobs: Record<string, JobSettings>;
  /** A source that only wraps one folder is copied as it is. */
  keepOuter: boolean;
  /** Folders added by hand as destinations. */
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

export const sourceFromOffload = (offload: Offload): OffloadSource => ({
  name: offload.roll_name,
  path: offload.source_root,
  offload,
});

/** A roll name the server accepts, guessed from the card or folder name. */
export function defaultRollName(source: OffloadSource): string {
  const cleaned = source.name.replace(/[^A-Za-z0-9_.-]+/g, "_").replace(/^[^A-Za-z0-9]+/, "");
  return cleaned.slice(0, 64) || "ROLL";
}

/** An offload's own tags and paths are the starting point when copying the rest of it. */
export const initialForm = (source: OffloadSource): WizardForm => ({
  roll: defaultRollName(source),
  camera: null,
  day: null,
  tags: source.offload?.tags ?? {},
  copyRows: source.offload?.copy_rows ?? [],
  skipped: new Set<string>(),
  workflows: [],
  jobs: {},
  keepOuter: false,
  folders: [],
});

/** server: at most this many `exclude` entries, and this many tags. */
export const MAX_PATHS = 10_000;

/** The copy jobs as far as the plan needs them: only the user sets paths for drives. */
export const previewJobs = (form: WizardForm): PreviewJob[] =>
  [...form.workflows, HAND].map((key) => {
    const { destinations = [], drivePaths = {} } = form.jobs[key] ?? {};
    return {
      workflow: key === HAND ? null : key,
      drive_paths: [...new Set(destinations.flatMap((d) => drivePaths[d] || []))],
    };
  });

/** The values that decide the plan: what the preview and the registration both send. */
export function planValues(form: WizardForm, exclude: string[], source: OffloadSource) {
  const choices = { tags: form.tags, copy_rows: form.copyRows, jobs: previewJobs(form) };
  if (source.offload) {
    return { ...choices, exclude: [...new Set([...source.offload.exclude, ...exclude])] };
  }
  const roll = form.roll.trim();
  return {
    ...choices,
    exclude,
    roll_name: ROLL_NAME.test(roll) ? roll : undefined,
    camera_uuid: form.camera,
    shoot_day_uuid: form.day,
  };
}

export type PlanValues = Omit<PlanPreviewRequest, "lines" | "offload">;

/** The copy jobs this makes: one per workflow, and one for files placed by hand, if any. */
export function jobKeys(form: WizardForm, preview: PlanPreview | undefined): string[] {
  const byHand = preview
    ? preview.jobs.some((job) => job.workflow === null)
    : form.workflows.length === 0 || handPlaced(form.tags, form.copyRows);
  return byHand ? [...form.workflows, HAND] : form.workflows;
}

/** What the user chose for a job, else what its workflow saves. */
export function settingsFor(
  form: WizardForm,
  key: string,
  workflows: Workflow[],
  choices: DestinationChoice[],
): JobSettings {
  const chosen = form.jobs[key];
  if (chosen) return chosen;
  const workflow = workflows.find((w) => w.uuid === key);
  // Unless the workflow says otherwise, files go to the locations of their paths.
  const locations = choices.filter((c) => c.kind === "locations").map((c) => c.key);
  if (!workflow) {
    const verify = "verified_with_source";
    return { destinations: locations, drivePaths: {}, verify, checksums: [], resolve: null };
  }
  const saved = choices.filter((c) => workflow.destinations.includes(c.label)).map((c) => c.key);
  return {
    destinations: workflow.destinations.length > 0 ? saved : locations,
    drivePaths: {},
    verify: workflow.verify_mode,
    checksums: workflow.extra_checksums,
    resolve: workflow.kind === "full" ? EMPTY_CHOICES : null,
  };
}

const destinationRequest = (
  c: DestinationChoice,
  drivePaths: JobSettings["drivePaths"],
): OffloadDestinationRequest =>
  c.volumePath === undefined
    ? { kind: "locations" }
    : {
        kind: "shuttle",
        label: c.label,
        volume_path: c.volumePath,
        ...(drivePaths[c.key] && { path_template: drivePaths[c.key] }),
      };

function jobRequest(
  { key, settings: s }: RegistrationInput["jobs"][number],
  { choices, workflows }: RegistrationInput,
): CopyJobRequest {
  const sync = hasSync(workflows.find((w) => w.uuid === key));
  return {
    workflow: key === HAND ? null : key,
    destinations: choices
      .filter((c) => s.destinations.includes(c.key))
      .map((c) => destinationRequest(c, s.drivePaths)),
    verify_mode: s.verify,
    extra_checksums: s.checksums,
    resolve: s.resolve && sendOptions(s.resolve, sync),
  };
}

interface RegistrationInput {
  project: Project;
  source: OffloadSource;
  form: WizardForm;
  choices: DestinationChoice[];
  workflows: Workflow[];
  jobs: Array<{ key: string; settings: JobSettings }>;
  reoffload: boolean;
  exclude: string[];
}

export function buildRegistration(input: RegistrationInput): OffloadRegistration {
  const { source, form } = input;
  const { tags, copy_rows, exclude } = planValues(form, input.exclude, source);
  const reg: OffloadRegistration = {
    project: input.project.uuid,
    source_root: source.path,
    volume_name: source.name,
    roll_name: form.roll.trim(),
    reoffload: input.reoffload,
    jobs: input.jobs.map((job) => jobRequest(job, input)),
    tags,
    copy_rows,
    exclude,
  };
  if (form.camera) reg.camera_uuid = form.camera;
  if (form.day) reg.shoot_day_uuid = form.day;
  return reg;
}

/** Why the roll name can't be used, or null. */
export function rollProblem(form: WizardForm): string | null {
  if (ROLL_NAME.test(form.roll.trim())) return null;
  return "Roll names use letters, digits, '_', '.' and '-' (up to 64, starting with a letter or digit).";
}
