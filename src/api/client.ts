import type { ApiErrorBody, ApiRequest, LauncherBridge } from "../../shared/bridge";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: Record<string, unknown>;
  readonly requestId: string | null;

  constructor(status: number, body: ApiErrorBody) {
    super(body.message);
    this.status = status;
    this.code = body.code;
    this.details = body.details ?? {};
    this.requestId = body.request_id ?? null;
  }
}

export function bridge(): LauncherBridge {
  if (!window.launcher) throw new Error("The launcher bridge is missing; run the app in Electron.");
  return window.launcher;
}

export async function request<T>(req: ApiRequest): Promise<T> {
  const result = await bridge().api.request(req);
  if (!result.ok) throw new ApiError(result.status, result.error);
  return result.data as T;
}

export const get = <T>(path: string, query?: ApiRequest["query"]) =>
  request<T>({ method: "GET", path, query });

/** A creating POST: always carries a fresh Idempotency-Key so retries never duplicate. */
export const create = <T>(path: string, body: unknown) =>
  request<T>({ method: "POST", path, body, idempotencyKey: crypto.randomUUID() });

export const post = <T>(path: string, body?: unknown) => request<T>({ method: "POST", path, body });

export const put = <T>(path: string, body: unknown) => request<T>({ method: "PUT", path, body });

export const remove = (path: string) => request<null>({ method: "DELETE", path });

export const patch = <T>(path: string, body: unknown, version?: number) =>
  request<T>({ method: "PATCH", path, body, ifMatch: version });

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError && err.code === "network_error") return "Can't reach the server.";
  const message = err instanceof Error ? err.message : String(err);
  // Errors thrown in the main process arrive wrapped by Electron's IPC.
  return message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "");
}
