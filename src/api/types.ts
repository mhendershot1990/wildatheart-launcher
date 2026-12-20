// Response shapes from wah-server. Auth, system, projects, shoot days, cameras and rolls match
// server/src/wah_server/schemas; Resolve jobs are in ./resolveTypes. Fields marked ASSUMED are
// ones the launcher needs that the server doesn't send yet (see README "API gaps"). Related
// records are referenced by uuid, as the server does.
// Replace with openapi-typescript output once the server's schema settles.

import type { CardFormat, SessionUser } from "../../shared/bridge";

export type { CardFormat, SessionUser };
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
  destination_template: string;
  fields: Record<string, string>;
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
  /** Deprecated on the server (the global ocf profile decides); the form doesn't send it. */
  destination_template?: string;
  /** Project field values by key (GET /project-fields says which exist). */
  fields?: Record<string, string | number>;
}

/** OptionOut: one choice of a `choice` project field. */
export interface ProjectFieldOption {
  uuid: Uuid;
  value: string;
  label: string;
  sort_order: number;
  attributes: Record<string, unknown>;
  archived_at: string | null;
  version: number;
}

/** ProjectFieldOut: an admin-defined project field (Admin → Project fields). */
export interface ProjectField {
  uuid: Uuid;
  key: string;
  label: string;
  field_type: "text" | "date" | "choice" | "number";
  required: boolean;
  pattern: string | null;
  sort_order: number;
  archived_at: string | null;
  version: number;
  options: ProjectFieldOption[];
}

/** ProjectUpdate: `fields` sets project field values (null clears one). Producers and admins. */
export type ProjectUpdate = Partial<ProjectCreate> & { fields?: Record<string, string | null> };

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

export type OffloadStatus =
  | "registering"
  | "pending"
  | "queued"
  | "not_started"
  | "copying"
  | "suspended"
  | "stalled"
  | "reconciling"
  | "completed"
  | "completed_with_warnings"
  | "failed"
  | "canceled";

/** DestinationOut: one attempt at one destination. */
export interface OffloadDestination {
  label: string;
  destination_path: string;
  absolute_destination_path: string;
  attempt: number;
  state: "completed" | "failed" | "canceled" | null;
  copy_destination_id: string | null;
}

/** OffloadOut (GET /offloads, GET /offloads/{uuid}). */
export interface Offload {
  uuid: Uuid;
  project_uuid: Uuid;
  roll_uuid: Uuid;
  roll_name: string;
  camera_uuid: Uuid | null;
  shoot_day_uuid: Uuid | null;
  status: OffloadStatus;
  layout: OffloadLayout;
  /** as_is only: the folder under the project root the source's tree lands in. */
  as_is_folder: string | null;
  /** Card-relative files or folders registered but not copied. */
  exclude: string[];
  /** Card-relative file or folder → path profile key chosen for this offload only. */
  profile_overrides: Record<string, string>;
  source_root: string;
  is_reoffload: boolean;
  expected_file_count: number;
  expected_bytes: number;
  planned_file_count: number;
  planned_bytes: number;
  /** The wah-copyd job copying it (set once the helper's first event reaches the server). */
  copy_job_id: string | null;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  destinations: OffloadDestination[];
}

export type PlanAction = "copy" | "skip" | "in_place";

/** `rules`: sorted by the project's copy rules; `as_is`: the source's own folder structure. */
export type OffloadLayout = "rules" | "as_is";

/** PlanPreviewRequest (POST /projects/{uuid}/copy-rules/preview): `offload` or `lines`. */
export interface PlanPreviewRequest {
  offload?: Uuid;
  lines?: Array<{ path: string; size: number; mtime?: string }>;
  layout?: OffloadLayout;
  as_is_folder?: string | null;
  roll_name?: string;
  camera_uuid?: Uuid | null;
  shoot_day_uuid?: Uuid | null;
  exclude?: string[];
  /** Card path → path profile key; replaces the offload's own. rules layout only. */
  profile_overrides?: Record<string, string>;
}

export interface VariableOption {
  value: string;
  label: string;
}

/** A value the copy plan needs and doesn't have (plan_requirements.py). */
export interface MissingVariable {
  name: string;
  label: string;
  source: "roll" | "camera" | "shoot_day" | "project_field" | "other";
  profiles: string[];
  /** The project field's key, for source project_field. */
  field: string | null;
  /** null: free text, or the record has to be edited. */
  options: VariableOption[] | null;
}

/** One path profile of the project (PathProfileOut), as the "Send to…" dropdown lists it. */
export interface PathProfile {
  uuid: Uuid;
  key: string;
  label: string;
  asset_type_key: string | null;
  app: "launcher" | "resolve" | "any";
  folder_template: string;
}

/** Who chose a plan row's profile: the user's override, a copy rule, or the default. */
export type PlanSource = "override" | "rule" | "default";

/** What one `profile_overrides` entry did: the clips it governs and where they go. */
export interface PlanOverride {
  /** The override's card path (the clip's first file in the wizard). */
  path: string;
  profile: string;
  /** null: a value the profile needs is missing. */
  target_folder: string | null;
  clip_count: number;
  file_count: number;
  bytes: number;
}

/** One target folder of the plan, per action and asset type. */
export interface PlanFolder {
  action: PlanAction;
  asset_type: string;
  profile: string | null;
  source: PlanSource;
  /** "": the project root itself; null: not copied, or a value it needs is missing. */
  target_folder: string | null;
  file_count: number;
  bytes: number;
}

export interface PlanPreview {
  layout: OffloadLayout;
  roll_name: string | null;
  card_format: CardFormat | string;
  clip_count: number;
  file_count: number;
  bytes: number;
  files_by_plan_state: Partial<Record<"planned" | "not_planned" | "in_place", number>>;
  folders: PlanFolder[];
  overrides: PlanOverride[];
  missing_variables: MissingVariable[];
  /** Planned targets another roll's files already use (max 20). */
  conflicts: string[];
  /** Nothing missing and no conflicts: the commit would succeed. */
  ready: boolean;
}

/** PlanLine: one card file in the committed plan (GET /offloads/{uuid}/plan). */
export interface PlanLine {
  /** Card-relative path. */
  path: string;
  /** The clip the file belongs to. The server sends null for now (files aren't grouped yet). */
  clip: string | null;
  action: PlanAction;
  asset_type: string;
  target_folder: string | null;
  target: string | null;
}

/** PlanPage */
export interface PlanPage {
  page: number;
  pages: number;
  lines: PlanLine[];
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

/** MountOut (GET /workstation/mounts): where a storage root is mounted on this workstation. */
export interface WorkstationMount {
  storage_root_key: string;
  mount_path: string;
}
