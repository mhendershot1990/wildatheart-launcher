// Response shapes from wah-server. Auth, system, projects, shoot days, cameras and rolls match
// server/src/wah_server/schemas; Resolve jobs are in ./resolveTypes. Fields marked ASSUMED are
// ones the launcher needs that the server doesn't send yet (see README "API gaps"). Related
// records are referenced by uuid, as the server does.
// Replace with openapi-typescript output once the server's schema settles.

import type { CardFormat, SessionUser } from "../../shared/bridge";
import type {
  ExtraChecksum,
  JobsAdded,
  PlanState,
  RegisteredDestination,
  RegisteredOffload,
  VerifyMode,
} from "../../shared/copyd";

export type { CardFormat, SessionUser };
export type {
  CopyJob,
  CopyRow,
  ExtraChecksum,
  FileTag,
  KeepFolders,
  OffloadStatus,
  VerifyMode,
} from "../../shared/copyd";
export type Uuid = string;
export type Role = SessionUser["role"];

export interface Page<T> {
  items: T[];
  next_cursor: string | null;
}

export interface Health {
  status: string;
  version: string;
  schema_revision: string | null;
  db_ok: boolean;
  last_backup_at: string | null;
  last_backup_ok: boolean | null;
  min_client_version: string;
}

export interface Me {
  actor: string;
  user_uuid: string | null;
  role: Role | null;
  scopes: string[];
  must_change_password: boolean;
}

export type RollStatus = "registered" | "offloading" | "secured" | "has_issues";

/** ProjectOut */
export interface Project {
  uuid: Uuid;
  code: string;
  name: string;
  client: string | null;
  status: "active" | "archived" | "deleted";
  /** Which storage root (e.g. the NAS) the project lives on. */
  storage_root_key: string;
  root_path: string;
  /** Rational, e.g. "25" or "24000/1001". */
  default_fps: string | null;
  required_copies: number;
  fields: Record<string, string>;
  /** Files have been registered: the folder is fixed and the code can't change. Until then the
   *  folder follows code/name/fields and the server renames it on disk. */
  has_files: boolean;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
  version: number;
}

/** ProjectDetail */
export interface ProjectDetail extends Project {
  rolls_total: number;
  rolls_by_status: Partial<Record<RollStatus, number>>;
}

/** ProjectCreate */
export interface ProjectCreate {
  code: string;
  name: string;
  client?: string | null;
  /** Admins only. Empty: the server names the folder from the project folder template. */
  root_path?: string | null;
  default_fps?: string | null;
  required_copies: number;
  /** Project field values by key (GET /project-fields says which exist). */
  fields?: Record<string, string | number>;
}

export type {
  ProjectField,
  ProjectFieldGroup,
  ProjectFieldOption,
  ProjectFolderPreview,
  ProjectFolderPreviewRequest,
} from "./projectTypes";

/** ProjectUpdate: `fields` sets project field values (null clears one). Producers and admins;
 *  `root_path` admins only. Changing `code` once the project has files is a 409 project_has_files. */
export type ProjectUpdate = Omit<Partial<ProjectCreate>, "fields"> & {
  fields?: Record<string, string | number | null>;
};

/** ShootDayOut */
export interface ShootDay {
  uuid: Uuid;
  project_uuid: Uuid;
  day_number: number;
  date: string | null;
  unit: string;
  /** {session} in paths; null means the day number (01, 02 …). */
  label: string | null;
  notes: string | null;
  version: number;
}

/** ShootDayCreate (the parts the launcher sends) */
export interface ShootDayCreate {
  day_number: number;
  date?: string | null;
  label?: string | null;
}

/** CameraOut */
export interface Camera {
  uuid: Uuid;
  project_uuid: Uuid;
  label: string;
  make: string | null;
  model: string | null;
  serial: string | null;
  version: number;
}

/** RollOut */
export interface Roll {
  uuid: Uuid;
  project_uuid: Uuid;
  camera_uuid: Uuid | null;
  shoot_day_uuid: Uuid | null;
  name: string;
  volume_name: string | null;
  volume_uuid: string | null;
  media_serial: string | null;
  capacity_bytes: number | null;
  card_format: CardFormat;
  status: RollStatus;
  secured_at: string | null;
  created_at: string;
  version: number;
}

export type ClipStatus = "registered" | "copying" | "partial" | "secured" | "failed" | "missing";
export type MetadataStatus = "pending" | "extracted" | "failed" | "unsupported";
export interface Clip {
  uuid: Uuid;
  clip_name: string;
  roll_uuid: Uuid;
  camera_uuid: Uuid | null;
  shoot_day_uuid: Uuid | null;
  status: ClipStatus;
  metadata_status: MetadataStatus;
  codec: string | null;
  width: number | null;
  height: number | null;
  fps: string | null;
  start_tc: string | null;
  duration_frames: number | null;
  audio_channels: number | null;
  /** ASSUMED: verified copies and total size of the clip's files. The server's clip list
   * doesn't send these yet, so they're optional and screens show "—". */
  copies?: number;
  bytes?: number;
}

/** ClipProxyOut: the clip's rendered output for one render preset (GET /clips/{uuid}). */
export interface ClipProxy {
  render_preset: Uuid;
  render_preset_key: string;
  render_preset_label: string;
  asset_uuid: Uuid;
  /** The project asset's status: reserved while rendering, written once done. */
  status: "reserved" | "written" | "failed" | "deleted";
  storage_root: string;
  relative_path: string;
  root_relative_path: string;
  /** On this workstation; null if it doesn't mount the root. */
  absolute_path: string | null;
  size_bytes: number | null;
  linked_in_resolve_at: string | null;
}

/** ClipDetail (GET /clips/{uuid}); files are left out until a screen needs them. */
export interface ClipDetail extends Clip {
  proxies: ClipProxy[];
}

/** OffloadOut (GET /offloads, GET /offloads/{uuid}), with its copy jobs. */
export type Offload = RegisteredOffload;
export type OffloadDestination = RegisteredDestination;

/** AssetTypeOut (GET /asset-types): what a file can be tagged as. */
export interface AssetType {
  uuid: Uuid;
  key: string;
  label: string;
  description: string | null;
  is_system: boolean;
  archived_at: string | null;
  version: number;
}

/** PathTemplateOut (GET /projects/{uuid}/path-templates). */
export interface PathTemplate {
  uuid: Uuid;
  /** null: studio-wide. */
  project_uuid: Uuid | null;
  key: string;
  label: string;
  type: "copy" | "render" | "folder";
  storage_root_key: string;
  folder: string;
  file_name: string | null;
  create_on_project_start: boolean;
  archived_at: string | null;
  version: number;
}

/** WorkflowOut (GET /projects/{uuid}/workflows): the project's own, then the studio's. */
export interface Workflow {
  uuid: Uuid;
  project_uuid: Uuid | null;
  key: string;
  /** ingest: tag and copy; resolve: Resolve steps; full: both; null: no steps yet. */
  kind: "ingest" | "resolve" | "full" | null;
  label: string;
  filter: Record<string, unknown> | null;
  steps: Array<{ type: string } & Record<string, unknown>>;
  /** Destinations to select at the start: "Locations", or a drive's name. */
  destinations: string[];
  verify_mode: VerifyMode;
  extra_checksums: ExtraChecksum[];
  archived_at: string | null;
  version: number;
}

/** A copy job as far as the preview needs it. */
export interface PreviewJob {
  /** null: the files placed by hand. */
  workflow: Uuid | null;
  /** The paths picked for its shuttle drives. */
  drive_paths: string[];
}

/** PlanPreviewRequest (POST /projects/{uuid}/copy-plan/preview): `offload` or `lines`. */
export interface PlanPreviewRequest extends Omit<JobsAdded, "jobs"> {
  offload?: Uuid;
  lines?: Array<{ path: string; size: number; mtime?: string }>;
  jobs: PreviewJob[];
  roll_name?: string;
  camera_uuid?: Uuid | null;
  shoot_day_uuid?: Uuid | null;
}

export interface VariableOption {
  value: string;
  label: string;
}

/** A value the copy plan needs and doesn't have (plan_requirements.py). */
export interface MissingVariable {
  name: string;
  label: string;
  source: "roll" | "camera" | "shoot_day" | "lang" | "project_field" | "other";
  path_templates: string[];
  /** The tagged or source folders it is for; empty: the whole offload. */
  paths: string[];
  /** The project field's key, for source project_field. */
  field: string | null;
  /** null: free text, or the record has to be edited. */
  options: VariableOption[] | null;
}

/** One target folder of the plan. A file with several places counts in each. */
export interface PlanFolder {
  /** wait: no copy job takes it yet. */
  action: "copy" | "skip" | "in_place" | "wait";
  /** null: untagged. */
  asset_type: string | null;
  path_template: string | null;
  /** null: by hand, or no job. */
  workflow: Uuid | null;
  /** What gave the asset type. */
  source: "tag" | "workflow" | "automatic" | null;
  /** The location's label; null: not copied, or `on_drive`. */
  location: string | null;
  /** On the shuttle drives that have this path. */
  on_drive: boolean;
  /** From the top of the location or drive; null: not copied, or a value it needs is missing. */
  target_folder: string | null;
  file_count: number;
  bytes: number;
}

/** PlanFiles: files with the same tag, action and paths. */
export interface PlanFiles {
  action: PlanFolder["action"];
  /** null: untagged. */
  asset_type: string | null;
  path_templates: string[];
  file_count: number;
  /** Empty for a source of more than 20,000 files. */
  paths: string[];
}

/** PlanPreview. Every `paths` lists files, or whole folders. */
export interface PlanPreview {
  roll_name: string | null;
  card_format: CardFormat | string;
  clip_count: number;
  file_count: number;
  bytes: number;
  files_by_plan_state: Partial<Record<PlanState, number>>;
  /** What each picked workflow takes, and (workflow null) what is placed by hand, if anything. */
  jobs: Array<{ workflow: Uuid | null; file_count: number; bytes: number }>;
  folders: PlanFolder[];
  tags: Array<{ path: string; target_folders: string[]; file_count: number; bytes: number }>;
  /** Every file once. */
  files: PlanFiles[];
  /** Files a job takes that have no tag. */
  untagged: string[];
  /** Files no job takes; they don't stop the others. */
  waiting: Array<{ asset_type: string | null; paths: string[] }>;
  /** Files several workflows want. */
  clashes: Array<{ workflows: Uuid[]; paths: string[] }>;
  /** Tagged files without a path. */
  unplaced: Array<{ asset_type: string; paths: string[] }>;
  missing_variables: MissingVariable[];
  /** `<location>/<path>` that another file has too (max 20). */
  conflicts: string[];
  /** Locations this workstation doesn't mount: a job can't copy to them. */
  unmounted: string[];
  /** A commit with exactly these jobs would succeed. */
  ready: boolean;
}

/** One file of a copy job's plan (GET /copy-jobs/{uuid}/plan). */
export interface CopyPlanLine {
  action: "copy" | "skip" | "in_place";
  /** Destination root → the file's path under it. */
  targets: Record<string, string>;
}

/** IssueOut (GET /issues?offload=…). */
export interface OffloadIssue {
  uuid: Uuid;
  kind: string;
  severity: "error" | "warning";
  message: string;
  details_json: Record<string, unknown> | null;
  detected_at: string;
  acknowledged_at: string | null;
  resolved_at: string | null;
  resolution: "retried" | "accepted" | "ignored" | "auto_cleared" | null;
  resolution_note: string | null;
}

/** StorageRootOut (GET /storage-roots): a location. */
export interface StorageRoot {
  uuid: Uuid;
  key: string;
  label: string;
  description: string | null;
  archived_at: string | null;
  version: number;
}

/** MountOut (GET /workstation/mounts): where a storage root is mounted on this workstation. */
export interface WorkstationMount {
  storage_root_key: string;
  mount_path: string;
}
