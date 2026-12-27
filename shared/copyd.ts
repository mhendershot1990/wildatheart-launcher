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
export type ScanSummary = Omit<ScanResult, "manifestPath"> & {
  scanId: string;
  /** The scanned folder (display only: the main process keeps its own copy). */
  source: string;
  /** Set when the source holds nothing but one folder (electron/engine/sourceShape.ts). */
  nested: NestedSource | null;
};

/**
 * The source holds exactly one folder and nothing else (hidden files aside): often a card picked
 * one level too high. `sameName`: that folder is called like the source (case-insensitive), as in
 * `…/C004R25P/C004R25P/…`, which keeping all folders would copy one folder deeper.
 */
export interface NestedSource {
  inner: string;
  sameName: boolean;
}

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
  verifyMode: "none" | "standard" | "paranoid";
  maxRetries: number;
  /** wah-copyd after 0.1.0: whether the job may replace files already at a target path. */
  overwrite?: boolean;
  createdAt: string;
  startedAt?: string;
  finishedAt?: string;
  errorSummary?: string;
  /** The server copy job's uuid for jobs the launcher started. */
  externalRef?: string;
  metadata?: unknown;
  destinations: JobDestination[];
  plan?: Record<string, unknown>;
}

/** `locations`: each file goes to the locations of its paths. `shuttle`: a drive with every file. */
export type OffloadDestinationRequest =
  | { kind: "locations" }
  | {
      kind: "shuttle";
      label: string;
      /** The mounted volume (or folder) on this workstation. */
      volume_path: string;
      /** Its own path, from the top of the drive. Without one: a folder per location. */
      path_template?: string;
    };

export type KeepFolders = "all" | "together";
export type VerifyMode = "none" | "verified" | "verified_with_source";
/** Made as well as xxh64, which is always on. */
export type ExtraChecksum = "xxh3_64" | "md5" | "sha1" | "sha256" | "c4";

/** What a source file or folder is, and what its place in the project needs. */
export interface FileTag {
  asset_type?: string;
  /** Path templates of type `copy`, each on another location: where it goes. */
  path_templates?: string[];
  keep?: KeepFolders;
  shoot_day_uuid?: string;
  camera_uuid?: string;
  roll?: string;
  lang?: string;
  /** Which of the picked workflows take it, when several want it. */
  workflows?: string[];
}

/** Which files → where they go, or left in place. */
export interface CopyRow {
  match: { asset_type?: string; path?: string; card_format?: string; role?: string };
  path_templates?: string[];
  in_place?: boolean;
  keep?: KeepFolders;
}

/** Where Resolve jobs run, in which Resolve project (null: the main one), with which audio. */
export interface ResolveOptions {
  target: { kind: "workstation" | "any_render_node" | "session" };
  resolve_project: string | null;
  audio_sources: "all" | "primary" | null;
  primary_recorder: string | null;
}

/** One copy job: what a workflow takes, or (`workflow: null`) the files placed by hand. */
export interface CopyJobRequest {
  workflow: string | null;
  destinations: OffloadDestinationRequest[];
  verify_mode?: VerifyMode;
  extra_checksums?: ExtraChecksum[];
  /** A Full workflow: send its clips to Resolve once this copy is verified. */
  resolve?: ResolveOptions | null;
}

/** POST /offloads/{uuid}/copy-jobs: jobs for files that still wait for one. */
export interface JobsAdded {
  jobs: CopyJobRequest[];
  /** Source-relative file or folder → tag. */
  tags: Record<string, FileTag>;
  copy_rows: CopyRow[];
  /** Source-relative files or folders to register but not copy (max 10,000). */
  exclude: string[];
}

/** POST /offloads body minus file_count/bytes, which come from the scan. */
export interface OffloadRegistration extends JobsAdded {
  project: string;
  roll_name?: string;
  camera_uuid?: string;
  shoot_day_uuid?: string;
  source_root: string;
  volume_name?: string;
  volume_uuid?: string;
  reoffload?: boolean;
}

/** One try at one destination. */
export interface RegisteredDestination {
  label: string;
  /** A shuttle drive's own path, if picked. */
  path_template: string | null;
  destination_path: string;
  absolute_destination_path: string;
  attempt: number;
  state: "completed" | "failed" | "canceled" | null;
  copyd_destination_id: string | null;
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

/** CopyJobOut: `uuid` is the wah-copyd job's `externalRef`. */
export interface CopyJob {
  uuid: string;
  offload_uuid: string;
  /** null: the files placed by hand. */
  workflow: string | null;
  label: string;
  status: OffloadStatus;
  verify_mode: VerifyMode;
  extra_checksums: ExtraChecksum[];
  /** Passed to wah-copyd's `startJob` as they are. */
  copyd_options: { verifyMode: string; hashAlgos: string[] };
  planned_file_count: number;
  planned_bytes: number;
  copyd_job_id: string | null;
  /** The locations join `destinations` at the commit. */
  to_locations: boolean;
  /** null: nothing goes to Resolve. */
  resolve_part: "waiting" | "sent" | "not_sent" | null;
  /** Why the Resolve part wasn't sent. */
  resolve_error: string | null;
  started_at: string | null;
  completed_at: string | null;
  destinations: RegisteredDestination[];
}

/** OffloadOut (GET /offloads/{uuid}). */
export interface RegisteredOffload {
  uuid: string;
  project_uuid: string;
  roll_uuid: string;
  roll_name: string;
  camera_uuid: string | null;
  shoot_day_uuid: string | null;
  status: OffloadStatus;
  copy_rows: CopyRow[];
  exclude: string[];
  tags: Record<string, FileTag>;
  source_root: string;
  is_reoffload: boolean;
  expected_file_count: number;
  expected_bytes: number;
  planned_file_count: number;
  planned_bytes: number;
  /** Files no copy job has taken yet. */
  waiting_file_count: number;
  created_at: string;
  jobs: CopyJob[];
}

/** One file line of a scan's manifest, as the wizard lists it. */
export interface ManifestFile {
  path: string;
  size: number;
  kind?: string;
  /** wah-copyd's clip hint (RED clips, image sequences); the server groups clips itself. */
  clip?: string;
}

export type PlanState = "planned" | "not_planned" | "in_place" | "waiting";

/** POST /offloads/{uuid}/manifest/commit: the plan preview shown before starting. */
export interface CommitOut {
  offload: RegisteredOffload;
  card_format: string;
  clip_count: number;
  files_by_plan_state: Partial<Record<PlanState, number>>;
  plan_pages: number;
}

/** One copy job as started: its wah-copyd job, or why it didn't start. */
export interface StartedJob {
  copyJobUuid: string;
  label: string;
  copyJob?: JobDetail;
  /** The in-place index job, when the plan has `in_place` files. */
  indexJob?: JobDetail;
  indexError?: string;
  error?: string;
}

export interface StartedOffload {
  offloadUuid: string;
  jobs: StartedJob[];
}

/** `copyd:start` options. */
export interface StartOptions {
  /**
   * The user confirmed replacing the files the target check found. Without it, the main process
   * refuses to start an offload whose planned targets already exist on a destination.
   */
  overwrite?: boolean;
}

/** One existing target on one destination: identical = same size and mtime (not hashed). */
export interface ExistingOn {
  label: string;
  /** Path under the destination root. */
  target: string;
  state: "identical" | "different";
  size: number;
}

/** A planned file that already exists on at least one destination. */
export interface ExistingTarget {
  /** Card-relative path (what `exclude` takes). */
  path: string;
  on: ExistingOn[];
}

/** An `ascmhl/` history folder found where this offload writes its manifest. */
export interface MhlHistory {
  /** Folder under the destination root holding `ascmhl/` ("" for the root itself). */
  folder: string;
  generations: number;
}

export interface DestinationCheck {
  label: string;
  root: string;
  /** Planned files looked up here. */
  checked: number;
  identical: number;
  different: number;
  history: MhlHistory[];
  /** Targets that couldn't be read (permissions, ...); counted as different. */
  unreadable: number;
}

/** `copyd:check-targets`: what the copy would replace on each destination. */
export interface TargetCheck {
  offloadUuid: string;
  /** Planned (copied) files. */
  planned: number;
  destinations: DestinationCheck[];
  /** Existing targets (the first MAX_LISTED; counts above are always complete). */
  existing: ExistingTarget[];
  truncated: boolean;
}

export interface RetriedJob {
  job: JobDetail;
  copyJob: CopyJob;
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
