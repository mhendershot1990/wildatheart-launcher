// Copy-engine and updater types the main process and the window share.

export type JsonObject = Record<string, unknown>;

export type JobState =
  "scheduled" | "running" | "paused" | "suspended" | "cancelled" | "failed" | "completed";

export interface JobDestination {
  id: string;
  rootPath: string;
  status: string;
}

/** A wah-copyd job (`startJob`, `job`, and each entry of `jobs`). */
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
  createdAt: string;
  startedAt?: string;
  finishedAt?: string;
  errorSummary?: string;
  metadata?: unknown;
  destinations: JobDestination[];
}

export type HelperState =
  "stopped" | "starting" | "ready" | "restarting" | "stopping" | "failed" | "unavailable";

/** The copy engine as the window sees it. `unavailable`: the helper binary wasn't found. */
export interface CopydStatus {
  helper: HelperState;
  /** Why it isn't running (binary missing, start failure), if it isn't. */
  error: string | null;
}

/** Any helper event line: progress, jobState, jobCompleted, volumeRemoved, ... */
export interface CopydEvent extends JsonObject {
  event: string;
  jobId?: string;
}

export type PackageState = "current" | "staged" | "installed" | "refused" | "error" | "skipped";

export interface PackageStatus {
  state: PackageState;
  current: string | null;
  promoted: string | null;
  /** The promoted build is older than the running one: an admin rolled back. */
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
