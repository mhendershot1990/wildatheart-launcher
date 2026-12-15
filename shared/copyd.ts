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
 * `…/C004R25P/C004R25P/…`, which Camera card mode would copy as `…/C004R25P/C004R25P/…` too.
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
  verifyMode: "standard" | "paranoid";
  maxRetries: number;
  /** wah-copyd after 0.1.0: whether the job may replace files already at a target path. */
  overwrite?: boolean;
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
  /** rules only: card path → path profile key, for this offload (the server checks both). */
  profile_overrides?: Record<string, string>;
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
  profile_overrides?: Record<string, string>;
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

/** `copyd:start` options: the copy settings, plus the overwrite confirmation. */
export interface StartOptions extends CopyOptions {
  /**
   * The user confirmed replacing the files the target check found. Without it, the main process
   * refuses to start an offload whose planned targets already exist on a destination.
   */
  overwrite?: boolean;
}

/** One existing target on one destination: identical = same size and mtime (not hashed). */
export interface ExistingOn {
  label: string;
  state: "identical" | "different";
  size: number;
}

/** A planned file that already exists on at least one destination. */
export interface ExistingTarget {
  /** Card-relative path (what `exclude` takes). */
  path: string;
  /** Path under the destination root: target_folder/path (As-is: the card path). */
  target: string;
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
