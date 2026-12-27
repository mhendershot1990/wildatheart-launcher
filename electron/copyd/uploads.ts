import { logPages, readNdjson } from "./ndjson";
import type { ServerClient } from "./serverClient";

// Paged uploads of the helper's local result files (dev-docs/03 §5 and §7):
// - wah-transfer-log/1 → POST /api/v1/copy-jobs/{uuid}/transfer-log  {job_id, page, lines}
// - wah-metadata/1     → POST /api/v1/copy-jobs/{uuid}/clip-metadata {page, lines}
// Header on the first page, summary on the last; the summary page triggers reconcile / finish.
// The server dedupes per page, so a resumed upload simply starts again from page 1.

export type UploadKind = "transfer-log" | "clip-metadata";

export class UploadError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "UploadError";
    this.status = status;
    this.code = code;
  }
  /** Worth retrying later (offline, timeout, 5xx, rate limit) rather than giving up. */
  get transient(): boolean {
    return this.status === 0 || this.status >= 500 || this.status === 429 || this.status === 408;
  }
}

export interface UploadResult {
  pages: number;
  results: string[];
}

const UPLOAD_TIMEOUT_MS = 120_000;

export async function uploadPagedFile(
  server: ServerClient,
  kind: UploadKind,
  copyJobUuid: string,
  file: string,
  jobId?: string,
): Promise<UploadResult> {
  const path = `/api/v1/copy-jobs/${copyJobUuid}/${kind}`;
  const results: string[] = [];
  let page = 0;
  for await (const lines of logPages(readNdjson(file))) {
    page += 1;
    const body = kind === "transfer-log" ? { job_id: jobId, page, lines } : { page, lines };
    const res = await server.call("POST", path, { body, timeoutMs: UPLOAD_TIMEOUT_MS });
    if (!res.ok) {
      const message = `${kind} page ${page} for ${copyJobUuid}: ${res.error.message}`;
      throw new UploadError(res.status, res.error.code, message);
    }
    results.push(String((res.data as { result?: unknown } | null)?.result ?? "ok"));
  }
  return { pages: page, results };
}
