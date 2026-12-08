// The contract between the Electron main process and the renderer (window.launcher).
// Types only: imported by electron/preload.ts and src/ alike.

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
  | { ok: true; status: number; data: unknown }
  | { ok: false; status: number; error: ApiErrorBody };

export interface LauncherSettings {
  serverUrl: string;
  /** Workstation uuid from the server admin UI; sent as X-WAH-Workstation. */
  workstationId: string;
  nasMountPath: string;
  shuttleTemplate: string;
  resolveAppPath: string;
  useAsRenderNode: boolean;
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

export interface OffloadStartRequest {
  offload_uuid: string;
  source_root: string;
  source_label: string;
  destinations: string[];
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
  /** Not implemented yet: these reject with a "not implemented" error. */
  offshoot: {
    status(): Promise<{ installed: boolean; version?: string }>;
    installHooks(): Promise<void>;
    setHookKey(key: string): Promise<void>;
    startOffload(req: OffloadStartRequest): Promise<void>;
    restartTransfer(offshootTransferId: string): Promise<void>;
  };
  resolve: {
    openClip(path: string): Promise<void>;
    relinkProxies(projectUuid: string): Promise<void>;
  };
  card: {
    /** Walk a card and build the offload manifest (dev-docs/03 §1). */
    scan(mountPath: string): Promise<unknown>;
  };
}
