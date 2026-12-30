// Resolve jobs, render presets and render nodes, as wah-server sends them
// (server/src/wah_server/schemas/resolve_jobs.py, resolve_config.py, resolve_projects.py,
// admin.py). dev-docs/10-resolve-jobs.md has the design.

import type { ResolveOptions } from "../../shared/copyd";
import type { Uuid, WorkstationMount } from "./types";

export type ResolveJobStatus =
  "queued" | "claimed" | "running" | "completed" | "completed_with_errors" | "failed" | "canceled";

export type JobTargetKind = "workstation" | "any_render_node" | "session";
export type AudioSources = "all" | "primary";
export type StepType = "open_project" | "import" | "sync_audio" | "build_timeline" | "render";

/** One workflow step copied into the job when it was sent, with its own status. */
export interface JobStep {
  index: number;
  type: StepType;
  status: "pending" | "running" | "completed" | "failed" | "skipped";
  options: Record<string, unknown>;
  message: string | null;
}

/** JobOut (GET /resolve-jobs, POST /resolve-jobs → {jobs}). One job per shoot day. */
export interface ResolveJob {
  uuid: Uuid;
  project_uuid: Uuid;
  project_code: string;
  shoot_day_uuid: Uuid;
  day_number: number;
  session: string;
  day_date: string | null;
  /** null: steps picked by hand. */
  workflow_uuid: Uuid | null;
  workflow_label: string | null;
  resolve_project_key: string;
  target: JobTargetKind;
  target_workstation_uuid: Uuid | null;
  target_user_uuid: Uuid | null;
  status: ResolveJobStatus;
  current_step: number | null;
  steps: JobStep[];
  audio_sources: AudioSources | null;
  primary_recorder: string | null;
  /** Lowest first, among unfinished jobs. */
  queue_position: number;
  attempts: number;
  max_attempts: number;
  lease_expires_at: string | null;
  claimed_by_workstation_uuid: Uuid | null;
  worker_kind: "headless" | "headed" | null;
  resolve_version: string | null;
  started_at: string | null;
  completed_at: string | null;
  error: string | null;
  created_at: string;
  /** Items by status (video and matched audio), e.g. {queued: 3, completed: 2}. */
  item_counts: Partial<Record<JobItemStatus, number>>;
}

export type JobItemStatus = "queued" | "running" | "completed" | "failed" | "skipped";

/** JobItemOut: one clip in a job (GET /resolve-jobs/{uuid}). */
export interface ResolveJobItem {
  uuid: Uuid;
  clip_uuid: Uuid;
  clip_name: string;
  role: "video" | "audio";
  roll: string;
  camera: string | null;
  recorder: string | null;
  status: JobItemStatus;
  progress: number | null;
  /** e.g. no_timecode, no_audio_match. */
  flags: string[];
  error: string | null;
}

/** JobDetail, trimmed to what the launcher shows. */
export interface ResolveJobDetail extends ResolveJob {
  items: ResolveJobItem[];
}

/** JobSend (POST /resolve-jobs). Clips and/or whole rolls; the server splits by shoot day. */
export interface ResolveJobSend extends ResolveOptions {
  project: Uuid;
  workflow: Uuid | null;
  /** Picked by hand; the server adds opening the project and importing. */
  steps?: Array<{ type: StepType } & Record<string, unknown>>;
  clips: Uuid[];
  rolls: Uuid[];
}

/** WaitingOut (GET /resolve-jobs/waiting): a Full workflow waiting for its own copy. */
export interface WaitingPart {
  copy_job_uuid: Uuid;
  offload_uuid: Uuid;
  roll: string;
  project_uuid: Uuid;
  project_code: string;
  workflow_label: string;
}

/** PresetOut (GET /render-presets). */
export interface RenderPreset {
  uuid: Uuid;
  key: string;
  label: string;
  resolve_preset_name: string;
  preset_file_name: string | null;
  preset_file_sha256: string | null;
  archived_at: string | null;
  version: number;
}

/** ResolveProjectOut (GET /projects/{uuid}/resolve-projects, main first). */
export interface ResolveProject {
  uuid: Uuid;
  project_uuid: Uuid;
  key: string;
  label: string;
  kind: "local" | "cloud";
  is_main: boolean;
  project_name: string;
  archived_at: string | null;
}

/** WorkstationOut (GET /workstation; all of them at GET /admin/workstations, admins only): render nodes have is_render_node. */
export interface Workstation {
  uuid: Uuid;
  hostname: string;
  display_name: string;
  /** Its folder for each location. */
  mounts: WorkstationMount[];
  is_render_node: boolean;
  /** Any request this workstation made (launcher or worker), at most once a minute. */
  last_seen_at: string | null;
  version: number;
}

/** WorkstationUpdate (PATCH /workstation). */
export interface WorkstationUpdate {
  display_name?: string;
  is_render_node?: boolean;
}
