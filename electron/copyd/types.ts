// wah-copyd/1 wire types (copy-manager/Sources/CopydCore) and the server shapes the copy flow
// uses (server/src/wah_server/schemas/{offloads,transfers,clips}.py). Main process only.

export type JsonObject = Record<string, unknown>;

/** `{"id", "ok": false, "error": {code, message}}` from the helper. */
export interface CopydErrorBody {
  code: string;
  message: string;
}

/** Any unsolicited line from the helper: `{"event": "<name>", ...}`. */
export interface CopydEvent extends JsonObject {
  event: string;
}

/** First line after start-up (CopydServer.startup). */
export interface ReadyEvent extends CopydEvent {
  event: "ready";
  protocol: string;
  version: string;
  home: string;
  spool: string;
  recoveredJobIds: string[];
  requeuedJobIds: string[];
  purgedStagingJobIds: string[];
  ffprobe: string | null;
}

/** `scan` result (CardScan.Result.json). The manifest itself stays on disk. */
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

export type JobState =
  "scheduled" | "running" | "paused" | "suspended" | "cancelled" | "failed" | "completed";

export interface JobDestination {
  id: string;
  rootPath: string;
  status: string;
}

/** `startJob` / `job` / `retry` / `cancel` result (CopydServer.jobDetail). */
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
  externalRef?: string;
  metadata?: unknown;
  destinations: JobDestination[];
  plan?: JsonObject;
}

export interface StartJobParams {
  source: string;
  destinations?: string[];
  label: string;
  mode?: "offload" | "index";
  planPath?: string;
  externalRef?: string;
  metadata?: JsonObject;
  hashAlgos?: string[];
  verifyMode?: "standard" | "paranoid";
  maxRetries?: number;
  ejectSourceWhenDone?: boolean;
  /**
   * Replace files already at a target path (wah-copyd keeps the old file until the new copy
   * verifies). Without it wah-copyd refuses them per file (`failureKind: "target_exists"`).
   */
  overwrite?: boolean;
  /** Extensions that may form image sequences: the server's `frame` file-type list. */
  frameExtensions?: string[];
  start?: boolean;
}

/** One spool file (EventSpool.append). */
export interface SpoolEnvelope {
  spool_id: string;
  type: string;
  occurred_at: string;
  source: string;
  payload: JsonObject;
}

// ---- Server side ----

export interface OffloadDestinationRequest {
  label: string;
  kind: "nas" | "shuttle";
  /** Shuttles only: the mounted volume on this workstation. */
  volume_path?: string;
}

/** `rules`: sorted by the project's copy rules; `as_is`: the source's own folder structure. */
export type OffloadLayout = "rules" | "as_is";

/** POST /offloads body minus the counts, which come from the scan. */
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

export interface OffloadDestinationOut {
  label: string;
  destination_path: string;
  absolute_destination_path: string;
  attempt: number;
  state: string | null;
  copy_destination_id: string | null;
}

export interface OffloadOut {
  uuid: string;
  project_uuid: string;
  roll_uuid: string;
  roll_name: string;
  status: string;
  source_root: string;
  copy_job_id: string | null;
  destinations: OffloadDestinationOut[];
  layout?: OffloadLayout;
  as_is_folder?: string | null;
  exclude?: string[];
  profile_overrides?: Record<string, string>;
  camera_uuid?: string | null;
  shoot_day_uuid?: string | null;
  [key: string]: unknown;
}

/** PATCH /offloads/{uuid} (registering only): only the keys sent change; null clears. */
export interface OffloadEdit {
  roll_name?: string;
  camera_uuid?: string | null;
  shoot_day_uuid?: string | null;
  layout?: OffloadLayout;
  as_is_folder?: string | null;
  exclude?: string[];
  profile_overrides?: Record<string, string>;
}

/** One file line of a scan's manifest (wah-manifest/1), as the wizard lists it. */
export interface ManifestFile {
  path: string;
  size: number;
  kind?: string;
  /** wah-copyd's clip hint (RED clips, image sequences); the server groups clips itself. */
  clip?: string;
}

export interface CommitOut {
  offload: OffloadOut;
  card_format: string;
  clip_count: number;
  files_by_plan_state: Partial<Record<"planned" | "not_planned" | "in_place", number>>;
  plan_pages: number;
}

export interface PlanLineOut {
  path: string;
  clip: string | null;
  action: "copy" | "skip" | "in_place";
  asset_type: string;
  target_folder: string | null;
}

export interface PlanPageOut {
  page: number;
  pages: number;
  lines: PlanLineOut[];
}
