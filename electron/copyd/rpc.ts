import type { CopydEvent, JsonObject } from "../../shared/copyd";
import type { CopydErrorBody } from "./types";

// The wah-copyd/1 request/response layer over newline-delimited JSON. Knows nothing about the
// child process: `write` sends one line, `handleLine` is fed every stdout line.

/** A request the helper answered with `ok: false`, or one that never got an answer. */
export class CopydRequestError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "CopydRequestError";
    this.code = code;
  }
}

/** Default per-command timeouts. A big card's scan or job creation can take minutes. */
export const DEFAULT_TIMEOUT_MS = 30_000;
export const COMMAND_TIMEOUT_MS: Record<string, number> = {
  scan: 15 * 60_000,
  startJob: 15 * 60_000,
  rerun: 15 * 60_000,
  verify: 5 * 60_000,
  mhlVerify: 5 * 60_000,
  transferLog: 5 * 60_000,
  probe: 30 * 60_000,
};

interface Pending {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

export interface Rpc {
  request<T = JsonObject>(cmd: string, params?: JsonObject, timeoutMs?: number): Promise<T>;
  /** Feed one stdout line. Returns the event it carried, if any. */
  handleLine(line: string): CopydEvent | null;
  /** Rejects everything in flight (the helper exited). */
  failAll(code: string, message: string): void;
  readonly inFlight: number;
}

function parse(line: string): JsonObject | null {
  try {
    const value: unknown = JSON.parse(line);
    return value && typeof value === "object" && !Array.isArray(value)
      ? (value as JsonObject)
      : null;
  } catch {
    return null;
  }
}

export function createRpc(write: (line: string) => void): Rpc {
  const pending = new Map<number, Pending>();
  let nextId = 1;

  function settle(id: number, outcome: { ok: true; value: unknown } | { ok: false; error: Error }) {
    const entry = pending.get(id);
    if (!entry) return;
    pending.delete(id);
    clearTimeout(entry.timer);
    if (outcome.ok) entry.resolve(outcome.value);
    else entry.reject(outcome.error);
  }

  function handleResponse(message: JsonObject): void {
    const id = message.id;
    if (typeof id !== "number") return; // a response to a request we never sent
    if (message.ok === true) {
      settle(id, { ok: true, value: message.result ?? {} });
      return;
    }
    const body = (message.error ?? {}) as Partial<CopydErrorBody>;
    const error = new CopydRequestError(body.code ?? "failed", body.message ?? "wah-copyd error");
    settle(id, { ok: false, error });
  }

  return {
    get inFlight() {
      return pending.size;
    },
    request<T>(cmd: string, params: JsonObject = {}, timeoutMs?: number): Promise<T> {
      const id = nextId++;
      const limit = timeoutMs ?? COMMAND_TIMEOUT_MS[cmd] ?? DEFAULT_TIMEOUT_MS;
      return new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => {
          const error = new CopydRequestError(
            "timeout",
            `wah-copyd ${cmd} timed out after ${limit} ms`,
          );
          settle(id, { ok: false, error });
        }, limit);
        pending.set(id, { resolve: resolve as (v: unknown) => void, reject, timer });
        try {
          write(JSON.stringify({ id, cmd, params }));
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          settle(id, { ok: false, error: new CopydRequestError("not_running", message) });
        }
      });
    },
    handleLine(line: string): CopydEvent | null {
      const message = parse(line.trim());
      if (!message) return null;
      if (typeof message.event === "string") return message as CopydEvent;
      if ("ok" in message) handleResponse(message);
      return null;
    },
    failAll(code: string, message: string): void {
      for (const id of [...pending.keys()]) {
        settle(id, { ok: false, error: new CopydRequestError(code, message) });
      }
    },
  };
}
