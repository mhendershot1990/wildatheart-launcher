import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import type { ChildLike } from "./process";
import type { ApiCall, ServerClient } from "./serverClient";

// Test doubles shared by the electron/copyd and electron/updater tests. Not imported by app code.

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
