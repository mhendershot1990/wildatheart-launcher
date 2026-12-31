import fs from "node:fs";
import type { ServerClient } from "./serverClient";
import { pendingSpoolFiles, quarantine, readEnvelope } from "./spoolFiles";
import type { SpoolEnvelope } from "./types";
import { uploadPagedFile, UploadError } from "./uploads";

// Drains wah-copyd's durable spool to POST /hooks/transfer/events (dev-docs/03 "Never losing an
// event"): oldest first, 5 s timeout, delete only after a 2xx (the server dedupes on spool_id).
// `job.completed` and `metadata.ready` also carry a local file; it is uploaded in pages *before*
// the spool file is deleted, so a crash mid-upload just repeats it (pages are idempotent).

export type SenderState = "idle" | "sending" | "offline" | "unauthorized" | "held" | "stopped";

export interface SenderStatus {
  state: SenderState;
  pending: number;
  sent: number;
  rejected: number;
  lastError?: string;
}

export interface SpoolSenderDeps {
  server: ServerClient;
  /** The helper's spool directory (from its `ready` line); null until known. */
  spoolDir: () => string | null;
  /** Rewrites a job's transfer log when the event says writing it failed (wah-copyd transferLog). */
  regenerateTransferLog?: (jobId: string) => Promise<string>;
  onStatus?: (status: SenderStatus) => void;
  intervalMs?: number;
  eventTimeoutMs?: number;
  backoff?: { initialMs: number; maxMs: number };
}

type Outcome = "sent" | "rejected" | "offline" | "unauthorized";

const PERMANENT = new Set([400, 404, 409, 413, 422]);

function classify(status: number): Outcome {
  if (status >= 200 && status < 300) return "sent";
  if (status === 401 || status === 403) return "unauthorized";
  if (PERMANENT.has(status)) return "rejected";
  return "offline";
}

const text = (v: unknown): string | undefined => (typeof v === "string" && v ? v : undefined);

export class SpoolSender {
  private readonly deps: SpoolSenderDeps;
  private status: SenderStatus = { state: "idle", pending: 0, sent: 0, rejected: 0 };
  private running: Promise<void> | null = null;
  private again = false;
  private holds = 0;
  /** Set by stop(): nothing is sent (kicks included) until start(). */
  private stopped = false;
  private interval: ReturnType<typeof setInterval> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private delay: number;

  constructor(deps: SpoolSenderDeps) {
    this.deps = deps;
    this.delay = deps.backoff?.initialMs ?? 5_000;
  }

  get current(): SenderStatus {
    return { ...this.status };
  }

  /** Drains now and every `intervalMs` (default 60 s). */
  start(): void {
    this.stop();
    this.stopped = false;
    this.update({ state: "idle" });
    this.interval = setInterval(() => void this.kick(), this.deps.intervalMs ?? 60_000);
    void this.kick();
  }

  stop(): void {
    this.stopped = true;
    if (this.interval) clearInterval(this.interval);
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.interval = null;
    this.retryTimer = null;
    this.update({ state: "stopped" });
  }

  /** Requests a drain (call it on every helper event). Resolves when the queue has been tried. */
  kick(): Promise<void> {
    if (this.stopped) return Promise.resolve();
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = this.loop().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  /** Runs `fn` with sending paused (after any in-flight drain finishes), then drains. */
  async hold<T>(fn: () => Promise<T>): Promise<T> {
    this.holds += 1;
    await this.running;
    this.update({ state: "held" });
    try {
      return await fn();
    } finally {
      this.holds -= 1;
      if (this.holds === 0) {
        this.update({ state: "idle" });
        void this.kick();
      }
    }
  }

  private async loop(): Promise<void> {
    do {
      this.again = false;
      await this.drainOnce();
    } while (this.again && this.holds === 0);
  }

  private async drainOnce(): Promise<void> {
    const dir = this.deps.spoolDir();
    if (!dir || this.holds > 0) return;
    const files = pendingSpoolFiles(dir);
    this.update({ state: "sending", pending: files.length });
    for (const [index, file] of files.entries()) {
      if (this.holds > 0 || this.stopped) return;
      const outcome = await this.sendFile(file);
      if (outcome === "offline" || outcome === "unauthorized") return this.pause(outcome);
      this.update({ pending: files.length - index - 1 });
    }
    this.resetBackoff();
    this.update({ state: "idle" });
  }

  private resetBackoff(): void {
    this.delay = this.deps.backoff?.initialMs ?? 5_000;
  }

  private pause(outcome: "offline" | "unauthorized"): void {
    this.update({ state: outcome });
    if (this.retryTimer) clearTimeout(this.retryTimer);
    const wait = this.delay;
    this.delay = Math.min(this.delay * 2, this.deps.backoff?.maxMs ?? 300_000);
    this.retryTimer = setTimeout(() => void this.kick(), wait);
  }

  /** The envelope, or the outcome to report when the file can't be read. */
  private load(file: string): SpoolEnvelope | Outcome {
    try {
      return readEnvelope(file);
    } catch (err) {
      if (!fs.existsSync(file)) return "sent"; // already handled by another drain
      return this.reject(file, `unreadable: ${(err as Error).message}`);
    }
  }

  private async sendFile(file: string): Promise<Outcome> {
    const envelope = this.load(file);
    if (typeof envelope === "string") return envelope;
    return text(envelope.payload.externalRef) ? this.sendEvent(file, envelope) : this.drop(file);
  }

  private async sendEvent(file: string, envelope: SpoolEnvelope): Promise<Outcome> {
    const res = await this.deps.server.call("POST", "/hooks/transfer/events", {
      body: envelope,
      timeoutMs: this.deps.eventTimeoutMs ?? 5_000,
    });
    const outcome = classify(res.status);
    if (!res.ok) {
      this.update({ lastError: `${envelope.type}: ${res.error.message}` });
      return outcome === "rejected"
        ? this.reject(file, `HTTP ${res.status} ${res.error.code}`)
        : outcome;
    }
    const result = (res.data as { result?: string } | null)?.result;
    const uploaded = result === "stored_unmatched" ? "sent" : await this.upload(file, envelope);
    if (uploaded !== "sent") return uploaded;
    fs.rmSync(file, { force: true });
    this.update({ sent: this.status.sent + 1 });
    return "sent";
  }

  /** A copy made without the server is none of its business. */
  private drop(file: string): Outcome {
    fs.rmSync(file, { force: true });
    return "sent";
  }

  private reject(file: string, reason: string): Outcome {
    quarantine(file, reason);
    this.update({ rejected: this.status.rejected + 1, lastError: reason });
    return "rejected";
  }

  /** The file upload that belongs to an accepted event, if any. */
  private async upload(file: string, envelope: SpoolEnvelope): Promise<Outcome> {
    try {
      await this.uploadFor(envelope);
      return "sent";
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.update({ lastError: message });
      if (err instanceof UploadError && !err.transient) {
        return err.status === 401 || err.status === 403
          ? "unauthorized"
          : this.reject(file, message);
      }
      return "offline";
    }
  }

  private async uploadFor(envelope: SpoolEnvelope): Promise<void> {
    const p = envelope.payload;
    const copyJob = text(p.externalRef);
    const jobId = text(p.jobId);
    if (!copyJob || !jobId) return; // a job started outside the launcher: nothing to attach to
    if (envelope.type === "job.completed") {
      const log = await this.transferLogPath(jobId, text(p.transferLogPath));
      await uploadPagedFile(this.deps.server, "transfer-log", copyJob, log, jobId);
    } else if (envelope.type === "metadata.ready") {
      const file = text(p.metadataPath);
      if (file && fs.existsSync(file)) {
        await uploadPagedFile(this.deps.server, "clip-metadata", copyJob, file);
      }
    }
  }

  private async transferLogPath(jobId: string, given: string | undefined): Promise<string> {
    if (given && fs.existsSync(given)) return given;
    if (!this.deps.regenerateTransferLog) {
      throw new UploadError(404, "transfer_log_missing", `No transfer log for job ${jobId}`);
    }
    return this.deps.regenerateTransferLog(jobId);
  }

  private update(patch: Partial<SenderStatus>): void {
    this.status = { ...this.status, ...patch };
    this.deps.onStatus?.(this.current);
  }
}

export function createSpoolSender(deps: SpoolSenderDeps): SpoolSender {
  return new SpoolSender(deps);
}
