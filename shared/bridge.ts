// The contract between the Electron main process and the renderer (window.launcher).
// Types only: imported by electron/preload.ts and src/ alike.

import type { CopydEvent, CopydStatus, JobDetail, SwapDecision, UpdaterStatus } from "./copyd";
import type { CopyRequest, CopyResult, Registration, ServerCopy, SourceFolders } from "./copies";
import type { ProxySetup, ProxyState } from "./proxies";

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
export type QueryValue = string | number | boolean | undefined;

export interface ApiRequest {
  method: HttpMethod;
  /** Path under /api/v1, or /api/v2. */
  path: string;
  /** "v2": the generic asset system (dev-docs/17). */
  api?: "v1" | "v2";
  query?: Record<string, QueryValue>;
  body?: unknown;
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
  /** This Mac's uuid, given by the server at sign-in; sent as X-WAH-Workstation. */
  workstationId: string;
  resolveAppPath: string;
  /** The render preset that was last chosen for proxies. */
  proxyPreset: string;
  /** The Resolve project proxies were last made in. */
  proxyProject: string;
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

export type EventStreamState = "connecting" | "open" | "closed" | "unauthenticated";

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
  thisMac: {
    /** Finds or adds this Mac on the server and remembers its id. Answers with WorkstationOut. */
    register(): Promise<ApiResult>;
    /** Which of these folders can be reached right now. */
    connected(folders: string[]): Promise<string[]>;
  };
  events: {
    start(): Promise<void>;
    stop(): Promise<void>;
    onState(cb: (state: EventStreamState) => void): Unsubscribe;
  };
  shell: {
    reveal(path: string): Promise<void>;
    chooseFolder(defaultPath?: string): Promise<string | null>;
  };
  /** The wah-copyd copy engine (electron/engine, electron/copyd). */
  copyd: {
    status(): Promise<CopydStatus>;
    onEvent(cb: (event: CopydEvent) => void): Unsubscribe;
    onStatus(cb: (status: CopydStatus) => void): Unsubscribe;
  };
  /** Copying folders, with or without the server (electron/copies). */
  copies: {
    start(ask: CopyRequest): Promise<JobDetail>;
    /** Newest first. */
    list(): Promise<JobDetail[]>;
    /** Per file, for a copy that isn't running. */
    result(jobId: string): Promise<CopyResult>;
    cancel(jobId: string): Promise<void>;
    pause(jobId: string): Promise<void>;
    resume(jobId: string): Promise<void>;
    retry(jobId: string): Promise<void>;
    folders(source: string): Promise<SourceFolders>;
    /** Where the server puts a folder, as this Mac sees it. */
    target(ask: ServerCopy): Promise<string>;
    startOnServer(asks: ServerCopy[]): Promise<JobDetail[]>;
    /** null for a copy made without the server. */
    registration(jobId: string): Promise<Registration | null>;
    registerAgain(jobId: string): Promise<void>;
    /** Whether this Mac can make proxies, and the presets to choose from. */
    proxySetup(): Promise<ProxySetup>;
    /** null for a copy without proxies, or whose clips aren't on the server yet. */
    proxyState(jobId: string): Promise<ProxyState | null>;
    makeAgain(jobId: string): Promise<void>;
    stopMaking(jobId: string): Promise<void>;
  };
  /** Self-update from the NAS. Inert (status null) outside the packaged app. */
  updater: {
    status(): Promise<UpdaterStatus | null>;
    check(): Promise<UpdaterStatus | null>;
    relaunch(): Promise<SwapDecision>;
    onStatus(cb: (status: UpdaterStatus) => void): Unsubscribe;
  };
}
