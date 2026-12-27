import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import type { ChildLike } from "./process";
import type { ApiCall, ServerClient } from "./serverClient";
import type { CommitOut, CopyJob, OffloadOut, OffloadRegistration } from "./types";

// Test doubles shared by the electron/copyd and electron/updater tests. Not imported by app code.

/** One of a copy job's tries at a destination. */
export const destination = (label: string, root: string, attempt = 1) => ({
  label,
  path_template: null,
  destination_path: "x",
  absolute_destination_path: root,
  attempt,
  state: null,
  copyd_destination_id: null,
});

export function copyJob(over: Partial<CopyJob> = {}): CopyJob {
  return {
    uuid: "cj-1",
    offload_uuid: "off-1",
    workflow: null,
    label: "By hand",
    status: "pending",
    verify_mode: "verified_with_source",
    extra_checksums: [],
    copyd_options: { verifyMode: "paranoid", hashAlgos: ["xxh64"] },
    planned_file_count: 2,
    planned_bytes: 12,
    copyd_job_id: null,
    to_locations: true,
    resolve_part: null,
    resolve_error: null,
    started_at: null,
    completed_at: null,
    destinations: [destination("NAS", "/Volumes/NAS/WAH-7")],
    ...over,
  };
}

export function offloadOut(over: Partial<OffloadOut> = {}): OffloadOut {
  return {
    uuid: "off-1",
    project_uuid: "p",
    roll_uuid: "off-1",
    roll_name: "A001",
    camera_uuid: null,
    shoot_day_uuid: null,
    status: "pending",
    copy_rows: [],
    exclude: [],
    tags: {},
    source_root: "/Volumes/A001",
    is_reoffload: false,
    expected_file_count: 3,
    expected_bytes: 13,
    planned_file_count: 2,
    planned_bytes: 12,
    waiting_file_count: 0,
    created_at: "2026-12-01T10:00:00Z",
    jobs: [copyJob()],
    ...over,
  };
}

export const commitOut = (offload: OffloadOut = offloadOut(), plan_pages = 1): CommitOut => ({
  offload,
  card_format: "red",
  clip_count: 1,
  files_by_plan_state: { planned: 2 },
  plan_pages,
});

export const registration = (over: Partial<OffloadRegistration> = {}): OffloadRegistration => ({
  project: "p",
  roll_name: "A001",
  source_root: "/Volumes/A001",
  jobs: [{ workflow: null, destinations: [{ kind: "locations" }] }],
  tags: {},
  copy_rows: [],
  exclude: [],
  ...over,
});

/** A child process whose stdio are in-memory streams. `requests` collects parsed stdin lines. */
export class FakeChild extends EventEmitter implements ChildLike {
  stdin = new PassThrough();
  stdout = new PassThrough();
  stderr = new PassThrough();
  requests: Array<{ id: number; cmd: string; params: Record<string, unknown> }> = [];
  killed: string[] = [];
  private buffer = "";

  constructor() {
    super();
    this.stdin.on("data", (chunk: Buffer) => {
      this.buffer += chunk.toString();
      let nl = this.buffer.indexOf("\n");
      while (nl !== -1) {
        const line = this.buffer.slice(0, nl);
        this.buffer = this.buffer.slice(nl + 1);
        nl = this.buffer.indexOf("\n");
        if (line.trim()) this.requests.push(JSON.parse(line));
        this.emit("request", this.requests.at(-1));
      }
    });
  }

  send(message: object): void {
    this.stdout.write(`${JSON.stringify(message)}\n`);
  }

  ready(extra: object = {}): void {
    this.send({ event: "ready", protocol: "wah-copyd/1", version: "0.1.0", spool: "/s", ...extra });
  }

  reply(id: number, result: object): void {
    this.send({ id, ok: true, result });
  }

  exit(code: number | null = 0, signal: string | null = null): void {
    this.emit("exit", code, signal);
  }

  kill(signal: NodeJS.Signals = "SIGTERM"): boolean {
    this.killed.push(signal);
    return true;
  }
}

/** Lets pending stream/readline callbacks run. */
export function flush(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

export interface RecordedCall extends ApiCall {
  method: string;
  path: string;
}

/** A ServerClient that answers from `handler` and records every call. */
export function fakeServer(
  handler: (
    call: RecordedCall,
  ) => { status: number; data?: unknown } | Promise<{ status: number; data?: unknown }>,
): ServerClient & { calls: RecordedCall[] } {
  const calls: RecordedCall[] = [];
  return {
    calls,
    async call(method, path, options = {}) {
      const recorded = { method, path, ...options };
      calls.push(recorded);
      const { status, data } = await handler(recorded);
      if (status >= 200 && status < 300) return { ok: true, status, data: data ?? null };
      const error = (data as { error?: { code: string; message: string } } | undefined)?.error;
      return {
        ok: false,
        status,
        error: error ?? { code: "http_error", message: `HTTP ${status}` },
      };
    },
  };
}
