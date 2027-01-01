import { randomUUID } from "node:crypto";

// A tiny server client for the copy flow. Unlike electron/http.ts it can reach /hooks/* (outside
// /api/v1), takes a per-call timeout and a per-call credential. fetch, URL and headers are
// injected so the flow is testable without Electron.

/** Same shape as the renderer bridge's ApiResult (server error body: errors.py). */
export interface ApiErrorBody {
  code: string;
  message: string;
  details?: Record<string, unknown>;
  request_id?: string | null;
}

export type ApiResult =
  { ok: true; status: number; data: unknown } | { ok: false; status: number; error: ApiErrorBody };

export interface ApiCall {
  body?: unknown;
  query?: Record<string, string | number | undefined>;
  idempotencyKey?: string;
  timeoutMs?: number;
}

export interface ServerClient {
  /** `path` is absolute from the server root, e.g. "/api/v1/offloads" or "/hooks/transfer/events". */
  call(
    method: "GET" | "POST" | "PATCH" | "DELETE",
    path: string,
    options?: ApiCall,
  ): Promise<ApiResult>;
}

export interface ServerClientDeps {
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  baseUrl: () => string;
  /** X-WAH-Workstation, X-Request-ID and Authorization for this call. */
  headers: () => Record<string, string>;
  defaultTimeoutMs?: number;
}

function url(base: string, path: string, query: ApiCall["query"]): string {
  const target = new URL(path, base);
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined) target.searchParams.set(key, String(value));
  }
  return target.toString();
}

async function readJson(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { error: { code: "bad_response", message: `Unexpected response (${res.status})` } };
  }
}

function callHeaders(deps: ServerClientDeps, options: ApiCall): Record<string, string> {
  const headers: Record<string, string> = { "X-Request-ID": randomUUID(), ...deps.headers() };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (options.idempotencyKey) headers["Idempotency-Key"] = options.idempotencyKey;
  return headers;
}

async function toResult(res: Response): Promise<ApiResult> {
  const data = await readJson(res);
  if (res.ok) return { ok: true, status: res.status, data };
  const error = (data as { error?: { code: string; message: string } } | null)?.error;
  return {
    ok: false,
    status: res.status,
    error: error ?? { code: "http_error", message: `Server returned ${res.status}` },
  };
}

export function createServerClient(deps: ServerClientDeps): ServerClient {
  return {
    async call(method, path, options = {}) {
      const timeout = options.timeoutMs ?? deps.defaultTimeoutMs ?? 30_000;
      try {
        const res = await deps.fetch(url(deps.baseUrl(), path, options.query), {
          method,
          headers: callHeaders(deps, options),
          body: options.body === undefined ? undefined : JSON.stringify(options.body),
          signal: AbortSignal.timeout(timeout),
        });
        return await toResult(res);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return { ok: false, status: 0, error: { code: "network_error", message } };
      }
    },
  };
}

/** Throws a readable error for a failed call; returns the data otherwise. */
export function unwrap<T>(result: ApiResult, what: string): T {
  if (result.ok) return result.data as T;
  const error = new Error(`${what}: ${result.error.message}`) as Error & {
    code?: string;
    status?: number;
  };
  error.code = result.error.code;
  error.status = result.status;
  throw error;
}
