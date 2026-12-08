// Response shapes from wah-server. Auth/system types match server/src/wah_server/schemas today;
// the rest follow dev-docs/02 + 04 and are marked ASSUMED where the launcher needs a field the
// docs don't promise yet (see README "API gaps"). Replace with openapi-typescript output later.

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

export interface ProjectCounts {
  rolls: number;
  clips: number;
  open_issues: number;
  secured_pct: number;
}

export interface Project {
  uuid: Uuid;
  code: string;
  name: string;
  client: string | null;
  status: "active" | "archived";
  root_path: string;
  default_fps: string | null;
  required_copies: number;
  destination_template: string;
  version: number;
  /** ASSUMED on the list endpoint; docs only promise counts on GET /projects/{uuid}. */
  counts?: ProjectCounts;
}

export interface ProjectCreate {
  code: string;
  name: string;
  client?: string;
  root_path: string;
  default_fps?: string;
  required_copies: number;
  destination_template: string;
}

export interface ShootDay {
  uuid: Uuid;
  day_number: number;
  date: string | null;
}

export interface Camera {
  uuid: Uuid;
  label: string;
  make: string | null;
  model: string | null;
}

export type RollStatus = "registered" | "offloading" | "secured" | "has_issues";

export interface Roll {
  uuid: Uuid;
  name: string;
  /** ASSUMED: camera label and day number denormalized onto list rows. */
  camera: string | null;
  day_number: number | null;
  card_format: CardFormat;
  status: RollStatus;
  secured_at: string | null;
}

export type ClipStatus = "registered" | "copying" | "partial" | "secured" | "failed" | "missing";
export type MetadataStatus = "pending" | "extracted" | "failed" | "unsupported";
export type ProxyState = "queued" | "rendering" | "completed" | "failed";

export interface ClipProxy {
  preset: Uuid;
  state: ProxyState;
  path: string | null;
  size_bytes: number | null;
  linked_in_resolve: boolean;
}

export interface Clip {
  uuid: Uuid;
  clip_name: string;
  /** ASSUMED: roll name, camera label, day number denormalized onto list rows. */
  roll: string;
  camera: string | null;
  day_number: number | null;
  status: ClipStatus;
  metadata_status: MetadataStatus;
  codec: string | null;
  width: number | null;
  height: number | null;
  fps: string | null;
  start_tc: string | null;
  duration_frames: number | null;
  audio_channels: number | null;
  /** ASSUMED: verified copies and total size of the clip's files. */
  copies: number;
  bytes: number;
  /** ASSUMED: proxy summary per preset on list rows (needed by the Proxies screen). */
  proxies: ClipProxy[];
}

export interface ProxyPreset {
  uuid: Uuid;
  name: string;
  resolve_render_preset: string;
  codec: string;
  width: number;
  height: number;
  output_template: string;
  is_default: boolean;
}

export type OffloadStatus =
  | "pending"
  | "not_started"
  | "queued"
  | "copying"
  | "stalled"
  | "reconciling"
  | "completed"
  | "completed_with_warnings"
  | "failed"
  | "canceled";

export interface OffloadSummary {
  uuid: Uuid;
  roll: string;
  camera: string | null;
  day_number: number | null;
  source_root: string;
  status: OffloadStatus;
  started_by: string;
  started_at: string | null;
  expected_file_count: number;
  expected_bytes: number;
}

export interface OffloadDestination {
  label: string;
  absolute_destination_path: string;
  attempt: number;
  offshoot_transfer_id: string | null;
  state: "Success" | "Failed" | "Warnings" | "Canceled" | "Stopped" | null;
  bytes_copied: number | null;
}

export interface OffloadIssue {
  uuid: Uuid;
  kind: string;
  severity: "error" | "warning";
  message: string;
  destination_label: string | null;
  file_path: string | null;
  acknowledged_at: string | null;
}

export interface OffloadDetail extends OffloadSummary {
  destinations: OffloadDestination[];
  issues: OffloadIssue[];
}

export type ProxyJobStatus =
  | "queued"
  | "claimed"
  | "rendering"
  | "completed"
  | "completed_with_errors"
  | "failed"
  | "canceled";

export interface ProxyJob {
  uuid: Uuid;
  preset: string;
  status: ProxyJobStatus;
  priority: number;
  requested_by: string;
  claimed_by: string | null;
  created_at: string;
  items: { total: number; completed: number; failed: number; skipped: number };
  progress: number;
  error: string | null;
}

export interface ProxyJobCreate {
  project: Uuid;
  preset: Uuid;
  clips: Uuid[];
  priority: number;
  rerender: boolean;
}

/** ASSUMED endpoint: GET /render-nodes (workstations with is_render_node, readable by viewers). */
export interface RenderNode {
  uuid: Uuid;
  display_name: string;
  last_seen_at: string | null;
  current_job: Uuid | null;
}
