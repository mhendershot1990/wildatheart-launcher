// wah-copyd/1 wire types (copy-manager/Sources/CopydCore) that only the main process needs. The
// ones the window sees too are in shared/copyd.ts.

import type { CopydEvent, JsonObject } from "../../shared/copyd";

export interface CopydClient {
  request<T = JsonObject>(cmd: string, params?: JsonObject, timeoutMs?: number): Promise<T>;
}

/** `{"id", "ok": false, "error": {code, message}}` from the helper. */
export interface CopydErrorBody {
  code: string;
  message: string;
}

/** First line after start-up (CopydServer.startup). */
export interface ReadyEvent extends CopydEvent {
  event: "ready";
  protocol: string;
  version: string;
  spool: string;
}

/** `scan` result (CardScan.Result.json). The manifest itself stays on disk. */
export interface ScanResult {
  manifestPath: string;
  fileCount: number;
  totalBytes: number;
  isCameraCard: boolean;
}
