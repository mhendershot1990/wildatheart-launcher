// Copy-engine and updater types the renderer sees through window.launcher.copyd / .updater.
// Copies of electron/copyd/types.ts, copyd/service.ts and updater/updater.ts (the renderer can't
// import main-process modules); electron/copydTypesCheck.ts fails the typecheck if they drift.

/** `scan` result: a summary only, the manifest itself stays on disk. */
export interface ScanResult {
  manifestPath: string;
  fileCount: number;
  totalBytes: number;
  clipCount: number;
  isCameraCard: boolean;
  kinds: Record<string, number>;
  vendor: string | null;
  reelName: string | null;
}

/** What the renderer gets back from a scan: the summary under an opaque id. The manifest path
 * stays in the main process; register with the id. */
export type ScanSummary = Omit<ScanResult, "manifestPath"> & { scanId: string };

export type JobState =
  "scheduled" | "running" | "paused" | "suspended" | "cancelled" | "failed" | "completed";

export interface JobDestination {
  id: string;
  rootPath: string;
  status: string;
}

/** A wah-copyd job (`startJob`, `job`, `retry`, `cancel`, and each entry of `jobs`). */
export interface JobDetail {
  jobId: string;
  label: string;
  state: JobState;
  mode: "offload" | "index" | "verify" | "mhlVerify";
  sourcePath: string;
  bytesTotal: number;
  bytesDone: number;
  filesTotal: number;
  filesDone: number;
  hashAlgos: string[];
  verifyMode: "standard" | "paranoid";
  maxRetries: number;
  createdAt: string;
  startedAt?: string;
  finishedAt?: string;
  errorSummary?: string;
  /** The offload uuid for jobs the launcher started. */
  externalRef?: string;
  metadata?: unknown;
  destinations: JobDestination[];
  plan?: Record<string, unknown>;
}

export interface OffloadDestinationRequest {
  label: string;
  kind: "nas" | "shuttle";
  /** Shuttles only: the mounted volume (or folder) on this workstation. */
  volume_path?: string;
}

/** `rules`: sorted by the project's copy rules; `as_is`: the source's own folder structure. */
export type OffloadLayout = "rules" | "as_is";

/** POST /offloads body minus file_count/bytes, which come from the scan. */
export interface OffloadRegistration {
  project: string;
  /** Required for `rules`; `as_is` without one gets a name the server derives. */
  roll_name?: string;
  layout?: OffloadLayout;
  /** as_is only: a folder under the project root (default: the root itself). */
  as_is_folder?: string;
  /** Card-relative files or folders to register but not copy (max 10,000). */
  exclude?: string[];
  camera_uuid?: string;
  shoot_day_uuid?: string;
  source_root: string;
  volume_name?: string;
  volume_uuid?: string;
  destinations: OffloadDestinationRequest[];
  reoffload?: boolean;
}

export interface CopyOptions {
  /** Extra algorithms besides xxh64 (always on). */
  hashAlgos?: string[];
  verifyMode?: "standard" | "paranoid";
  ejectSourceWhenDone?: boolean;
}

export interface RegisteredDestination {
  label: string;
  destination_path: string;
  absolute_destination_path: string;
  attempt: number;
  state: string | null;
  copy_destination_id: string | null;
}

export interface RegisteredOffload {
  uuid: string;
  project_uuid: string;
  roll_uuid: string;
  roll_name: string;
  status: string;
  source_root: string;
  copy_job_id: string | null;
  destinations: RegisteredDestination[];
  layout?: OffloadLayout;
  as_is_folder?: string | null;
  exclude?: string[];
  camera_uuid?: string | null;
  shoot_day_uuid?: string | null;
  [key: string]: unknown;
}

/** One file line of a scan's manifest, as the wizard lists it. */
export interface ManifestFile {
  path: string;
  size: number;
  kind?: string;
  /** wah-copyd's clip hint (RED clips, image sequences); the server groups clips itself. */
  clip?: string;
}

/** POST /offloads/{uuid}/manifest/commit: the plan preview shown before starting. */
export interface CommitOut {
  offload: RegisteredOffload;
  card_format: string;
  clip_count: number;
  files_by_plan_state: Partial<Record<"planned" | "not_planned" | "in_place", number>>;
  plan_pages: number;
}

export interface StartedOffload {
  offloadUuid: string;
  planPath: string;
  copyJob: JobDetail;
  indexJob?: JobDetail;
  indexError?: string;
}

export interface RetriedOffload {
  job: JobDetail;
  offload: RegisteredOffload;
}

export type HelperState =
  "stopped" | "starting" | "ready" | "restarting" | "stopping" | "failed" | "unavailable";

export type SenderState = "idle" | "sending" | "offline" | "unauthorized" | "held" | "stopped";

export interface SenderStatus {
  state: SenderState;
  pending: number;
  sent: number;
  rejected: number;
  lastError?: string;
}

/** The copy engine as the launcher sees it. `unavailable`: the helper binary wasn't found. */
export interface CopydStatus {
  helper: HelperState;
  version: string | null;
  protocol: string | null;
  spool: string | null;
  sender: SenderStatus;
  /** Why the engine isn't running (binary missing, start failure), if it isn't. */
  error?: string | null;
}

/** Any helper event line: progress, fileFinished, jobState, jobCompleted, volumeRemoved, ... */
export interface CopydEvent {
  event: string;
  jobId?: string;
  externalRef?: string;
  [key: string]: unknown;
}

export type PackageState = "current" | "staged" | "installed" | "refused" | "error" | "skipped";

export interface PackageStatus {
  state: PackageState;
  current: string | null;
  promoted: string | null;
  rollback?: boolean;
  message?: string;
}

export interface UpdaterStatus {
  checking: boolean;
  lastCheckedAt: string | null;
  launcher: PackageStatus;
  plugin: PackageStatus;
}

export interface SwapDecision {
  ok: boolean;
  reason?: string;
}
