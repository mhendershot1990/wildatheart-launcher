import type { ServerClient } from "./serverClient";
import type { JsonObject } from "./types";

// What the offload flow's steps share (offload.ts, register.ts, startJobs.ts, jobActions.ts).

export interface CopydClient {
  request<T = JsonObject>(cmd: string, params?: JsonObject, timeoutMs?: number): Promise<T>;
}

export type OffloadStep = "scanning" | "registering" | "manifest" | "committing" | "starting";

export interface Ctx {
  copyd: CopydClient;
  server: ServerClient;
  planDir: string;
  newKey: () => string;
  hold: <T>(fn: () => Promise<T>) => Promise<T>;
  progress: (step: OffloadStep, detail?: JsonObject) => void;
}

const PAGE_ATTEMPTS = 3;

export const base = (uuid: string) => `/api/v1/offloads/${uuid}`;
export const jobBase = (uuid: string) => `/api/v1/copy-jobs/${uuid}`;

/** Retries a call that failed for a transient reason (offline, 5xx); a 4xx is returned as is. */
export async function withRetry<T extends { ok: boolean; status: number }>(fn: () => Promise<T>) {
  let result = await fn();
  for (let attempt = 1; attempt < PAGE_ATTEMPTS && !result.ok; attempt += 1) {
    if (result.status !== 0 && result.status < 500) break; // a 4xx won't improve
    await new Promise((resolve) => setTimeout(resolve, 500 * attempt));
    result = await fn();
  }
  return result;
}
