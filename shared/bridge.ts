// The contract between the Electron main process and the renderer (window.launcher).
// Types only: imported by electron/preload.ts and src/ alike.

import type {
  CommitOut,
  CopydEvent,
  CopydStatus,
  JobDetail,
  ManifestFile,
  OffloadRegistration,
  RegisteredOffload,
  RetriedOffload,
  ScanSummary,
  StartedOffload,
  StartOptions,
  SwapDecision,
  TargetCheck,
  UpdaterStatus,
} from "./copyd";

export type HttpMethod = "GET" | "POST" | "PATCH" | "DELETE";
export type QueryValue = string | number | boolean | undefined;

export interface ApiRequest {
  method: HttpMethod;
  /** Path under /api/v1, e.g. "/projects". */
  path: string;
  query?: Record<string, QueryValue>;
  body?: unknown;
  /** Sent as Idempotency-Key on creating POSTs (dev-docs/03 §Idempotency). */
  idempotencyKey?: string;
  /** Sent as If-Match on PATCH/DELETE of versioned records. */
  ifMatch?: number;
}

/** The server's error body (server/src/wah_server/errors.py). */
export interface ApiErrorBody {
  code: string;
  message: string;
  details?: Record<string, unknown>;
  request_id?: string | null;
}

export type ApiResult =
  { ok: true; status: number; data: unknown } | { ok: false; status: number; error: ApiErrorBody };

export interface LauncherSettings {
  serverUrl: string;
  /** Workstation uuid from the server admin UI; sent as X-WAH-Workstation. */
  workstationId: string;
  nasMountPath: string;
  resolveAppPath: string;
  showInMenuBar: boolean;
  notifications: boolean;
}

/** Mirrors the server's UserOut. */
export interface SessionUser {
  uuid: string;
  username: string;
  display_name: string;
  email: string | null;
  role: "admin" | "producer" | "editor" | "assistant" | "viewer";
  is_active: boolean;
  must_change_password: boolean;
  last_login_at: string | null;
  created_at: string;
  version: number;
}

/** What the renderer gets after login. The token itself never leaves the main process. */
export interface SessionInfo {
  user: SessionUser;
  expires_at: string;
  must_change_password: boolean;
}

export interface ServerEvent {
  type: string;
  id?: string;
  data: unknown;
}

export type EventStreamState = "connecting" | "open" | "closed" | "unauthenticated";

export type CardFormat = "red" | "sony_xavc" | "sony_xocn" | "braw" | "canon" | "generic";
export type VolumeKind = "card" | "shuttle" | "nas" | "internal";

export interface MountedVolume {
  name: string;
  mount_path: string;
  kind: VolumeKind;
  capacity_bytes: number;
  free_bytes: number;
  detected_format?: CardFormat;
}

export type ScriptingState = "on" | "off" | "unknown";

/** What this Mac can tell about Resolve without talking to it (resolve:status). */
export interface ResolveLocalStatus {
  checkedAt: string;
  /** The resolveAppPath setting. */
  appPath: string;
  installed: boolean;
  /** CFBundleShortVersionString / CFBundleVersion from the bundle's Info.plist. */
  version: string | null;
  build: string | null;
  running: boolean;
  /** Started with -nogui (how the headless worker runs it). */
  headless: boolean;
  /** Preferences → System → General → External scripting, from Resolve's config.dat. */
  scripting: { state: ScriptingState; mode: number | null; file: string | null };
  /** A wah-resolve-worker process is running on this Mac. */
  workerRunning: boolean;
}

export interface Unsubscribe {
  (): void;
}

export interface LauncherBridge {
  platform: string;
  getVersion(): Promise<string>;
  settings: {
    get(): Promise<LauncherSettings>;
    update(patch: Partial<LauncherSettings>): Promise<LauncherSettings>;
  };
  auth: {
    current(): Promise<SessionInfo | null>;
    login(username: string, password: string): Promise<ApiResult>;
    logout(): Promise<void>;
  };
  api: {
    request(req: ApiRequest): Promise<ApiResult>;
  };
  events: {
    start(): Promise<void>;
    stop(): Promise<void>;
    onEvent(cb: (event: ServerEvent) => void): Unsubscribe;
    onState(cb: (state: EventStreamState) => void): Unsubscribe;
  };
  volumes: {
    list(): Promise<MountedVolume[]>;
    eject(mountPath: string): Promise<void>;
  };
  shell: {
    reveal(path: string): Promise<void>;
    chooseFolder(defaultPath?: string): Promise<string | null>;
  };
  /** The wah-copyd copy engine (electron/engine, electron/copyd/WIRING.md). */
  copyd: {
    status(): Promise<CopydStatus>;
    /** Walk a card or folder (file-system info only); the manifest stays in the main process. */
    scan(mountPath: string): Promise<ScanSummary>;
    /**
     * The scan's source holds only one folder (`summary.nested`): scan that folder instead. The
     * main process resolves it from the kept scan; the outer scan is forgotten.
     */
    scanInner(scanId: string): Promise<ScanSummary>;
    /** The scan's files (card-relative path, size, kind, clip hint), for the wizard's list. */
    manifest(scanId: string): Promise<ManifestFile[]>;
    /**
     * POST /offloads + manifest pages without the commit, so a big card can be previewed with
     * `{offload}` and changed with PATCH. Once per scan (a second call returns the same offload).
     */
    stage(reg: OffloadRegistration, scanId: string): Promise<RegisteredOffload>;
    /**
     * Commits the scan's offload (staging it first if needed; a staged one is PATCHed to `reg`):
     * returns the plan summary. `source_root` and the counts come from the scan, not from `reg`.
     * A refused commit keeps the offload staged, so the next call only PATCHes.
     */
    register(reg: OffloadRegistration, scanId: string): Promise<CommitOut>;
    /**
     * Cancel the scan's staged offload (if any) and forget the scan; with `keepScan` the scan
     * stays, so it can be staged again (e.g. with other destinations).
     */
    discard(scanId: string, keepScan?: boolean): Promise<void>;
    /**
     * Before starting an offload registered here: which planned targets already exist on each
     * destination (size + mtime compared, nothing hashed), and any `ascmhl/` history there.
     */
    checkTargets(offloadUuid: string): Promise<TargetCheck>;
    /**
     * Fetch the plan and start copying a registered offload (only the copy settings in options).
     * Refused while planned targets exist on a destination, unless `overwrite` confirms it.
     */
    start(offloadUuid: string, options?: StartOptions): Promise<StartedOffload>;
    retry(offloadUuid: string, jobId: string, destinationLabel?: string): Promise<RetriedOffload>;
    cancel(offloadUuid: string, jobIds?: string[]): Promise<void>;
    pause(jobId: string): Promise<unknown>;
    resume(jobId: string): Promise<unknown>;
    jobs(limit?: number): Promise<JobDetail[]>;
    /** Stores the workstation's copy_agent key; it never comes back to the renderer. */
    setAgentKey(key: string): Promise<void>;
    hasAgentKey(): Promise<boolean>;
    onEvent(cb: (event: CopydEvent) => void): Unsubscribe;
    onStatus(cb: (status: CopydStatus) => void): Unsubscribe;
  };
  /** Self-update from the NAS. Inert (status null) outside the packaged app. */
  updater: {
    status(): Promise<UpdaterStatus | null>;
    check(): Promise<UpdaterStatus | null>;
    relaunch(): Promise<SwapDecision>;
    onStatus(cb: (status: UpdaterStatus) => void): Unsubscribe;
  };
  /** DaVinci Resolve on this Mac (electron/resolveStatus.ts): read-only checks. */
  resolve: {
    status(): Promise<ResolveLocalStatus>;
  };
}
