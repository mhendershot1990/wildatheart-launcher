// Response shapes from wah-server. Auth, system, projects, shoot days, cameras and rolls match
// server/src/wah_server/schemas; clips, offloads and proxies follow dev-docs/02 + 04 (not built
// yet) and are marked ASSUMED where the launcher needs something the docs don't promise (see
// README "API gaps"). Related records are referenced by uuid, as the server does.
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
  root_path: string;
  /** Rational, e.g. "25" or "24000/1001". */
  default_fps: string | null;
  required_copies: number;
  destination_template: string;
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
  /** Defaults to Projects/<code> on the server. */
  root_path?: string | null;
  default_fps?: string | null;
  required_copies: number;
  destination_template?: string;
}

/** ShootDayOut */
export interface ShootDay {
  uuid: Uuid;
  project_uuid: Uuid;
  day_number: number;
  date: string | null;
  unit: string;
  notes: string | null;
  version: number;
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
  roll_uuid: Uuid;
  source_root: string;
  status: OffloadStatus;
  /** ASSUMED: the starting user's display name. */
  started_by: string;
  started_at: string | null;
  expected_file_count: number;
  expected_bytes: number;
}

/** POST /offloads body (dev-docs/03 §2). ASSUMED field names until phase 3 lands. */
export interface OffloadRegister {
  project: Uuid;
  roll_name: string;
  camera_uuid: Uuid | null;
  shoot_day_uuid: Uuid | null;
  source_root: string;
  volume_name: string;
  destination_labels: string[];
  reoffload: boolean;
  /** From the card scan: files + clip grouping. */
  manifest: unknown;
}

/** Registration response: where each destination should copy to on this workstation. */
export interface OffloadRegistered {
  uuid: Uuid;
  destinations: Array<{ label: string; absolute_destination_path: string }>;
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
  preset_uuid: Uuid;
  status: ProxyJobStatus;
  priority: number;
  /** ASSUMED: display names rather than uuids, for the queue table. */
  requested_by: string;
  claimed_by: string | null;
  created_at: string;
  /** ASSUMED: item counts and overall progress (0–1) on list rows. */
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
