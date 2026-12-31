import { randomUUID } from "node:crypto";
import { net } from "electron";
import type { ApiErrorBody, ApiRequest, ApiResult } from "../shared/bridge";
import { readToken } from "./credentials";
import { readSettings } from "./settings";

// All server traffic goes through the main process: the server has no CORS (the renderer is a
// file:// page), and the token stays out of the renderer. net.fetch uses the macOS trust store,
// so the Caddy internal CA trusted at workstation setup (dev-docs/07) just works.

const TIMEOUT_MS = 15_000;

export function apiUrl(path: string, query?: ApiRequest["query"], api = "v1"): string {
  const url = new URL(`/api/${api}${path}`, readSettings().serverUrl);
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined) url.searchParams.set(key, String(value));
  }
  return url.toString();
}

export function baseHeaders(): Record<string, string> {
  const headers: Record<string, string> = { "X-Request-ID": randomUUID() };
  const { workstationId } = readSettings();
  if (workstationId) headers["X-WAH-Workstation"] = workstationId;
  const token = readToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

function requestHeaders(req: ApiRequest): Record<string, string> {
  const headers = baseHeaders();
  if (req.body !== undefined) headers["Content-Type"] = "application/json";
  if (req.idempotencyKey) headers["Idempotency-Key"] = req.idempotencyKey;
  if (req.ifMatch !== undefined) headers["If-Match"] = String(req.ifMatch);
  return headers;
}

async function readBody(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { error: { code: "bad_response", message: `Unexpected response (${res.status})` } };
  }
}

export async function apiRequest(req: ApiRequest): Promise<ApiResult> {
  try {
    const res = await net.fetch(apiUrl(req.path, req.query, req.api), {
      method: req.method,
      headers: requestHeaders(req),
      body: req.body === undefined ? undefined : JSON.stringify(req.body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const data = await readBody(res);
    if (res.ok) return { ok: true, status: res.status, data };
    const error = (data as { error?: ApiErrorBody } | null)?.error ?? {
      code: "http_error",
      message: `Server returned ${res.status}`,
    };
    return { ok: false, status: res.status, error };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, status: 0, error: { code: "network_error", message } };
  }
}
