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
  verifyMode: "none" | "standard" | "paranoid";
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
  verifyMode?: string;
  maxRetries?: number;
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
export interface OffloadDestinationOut {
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
  destinations: OffloadDestinationOut[];
}

/** OffloadOut (GET /offloads/{uuid}). */
export interface OffloadOut {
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

/** PATCH /offloads/{uuid} (registering only): only the keys sent change; null clears. */
export interface OffloadEdit extends JobsAdded {
  roll_name?: string;
  camera_uuid?: string | null;
  shoot_day_uuid?: string | null;
}

/** One file line of a scan's manifest (wah-manifest/1), as the wizard lists it. */
export interface ManifestFile {
  path: string;
  size: number;
  kind?: string;
  /** wah-copyd's clip hint (RED clips, image sequences); the server groups clips itself. */
  clip?: string;
}

export type PlanState = "planned" | "not_planned" | "in_place" | "waiting";

export interface CommitOut {
  offload: OffloadOut;
  card_format: string;
  clip_count: number;
  files_by_plan_state: Partial<Record<PlanState, number>>;
  plan_pages: number;
}

export interface PlanLineOut {
  path: string;
  clip: string | null;
  action: "copy" | "skip" | "in_place";
  /** null only for skipped files. */
  asset_type: string | null;
  /** Destination root → the file's path under it. One it doesn't go to is left out. */
  targets: Record<string, string>;
}

export interface PlanPageOut {
  page: number;
  pages: number;
  lines: PlanLineOut[];
}
