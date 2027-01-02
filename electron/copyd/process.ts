import { spawn as nodeSpawn } from "node:child_process";
import { EventEmitter } from "node:events";
import readline from "node:readline";
import type { Readable, Writable } from "node:stream";
import { createRpc, CopydRequestError, type Rpc } from "./rpc";
import type { CopydEvent, JsonObject } from "../../shared/copyd";
import type { ReadyEvent } from "./types";

// Supervises the wah-copyd child: spawn, wait for `ready`, JSON-lines requests, restart with
// backoff when it dies unexpectedly, clean shutdown. The helper itself pauses running jobs on
// shutdown/stdin EOF and recovers them at the next start, so a restart never loses a copy.

export interface ChildLike {
  stdin: Writable | null;
  stdout: Readable | null;
  stderr: Readable | null;
  kill(signal?: NodeJS.Signals): boolean;
  on(event: "exit", listener: (code: number | null, signal: NodeJS.Signals | null) => void): this;
  on(event: "error", listener: (error: Error) => void): this;
}

export type SpawnFn = (command: string, args: string[]) => ChildLike;

export type CopydState = "stopped" | "starting" | "ready" | "restarting" | "stopping" | "failed";

/**
 * Fatal codes a restart can't fix (dev-docs/04 wah-copyd fatal codes). `store_newer_than_helper`:
 * a rollback bundled a helper older than its database; restarting would loop forever, so the
 * helper stays down until the launcher is updated again.
 */
const PERMANENT_FATALS = new Set(["store_newer_than_helper"]);

export interface CopydProcessOptions {
  binaryPath: string;
  /** Extra CLI args, e.g. ["--home", dir, "--spool", dir]. */
  args?: string[];
  spawn?: SpawnFn;
  /** How long to wait for the `ready` line. */
  startTimeoutMs?: number;
  /** Restart backoff: initial delay, cap, and how long a run must last to reset it. */
  backoff?: { initialMs: number; maxMs: number; resetAfterMs: number };
  /** How long `stop()` waits for the helper to exit before SIGTERM, then SIGKILL. */
  stopTimeoutMs?: number;
}

const DEFAULT_BACKOFF = { initialMs: 1_000, maxMs: 60_000, resetAfterMs: 60_000 };
const STDERR_LINES = 50;

const defaultSpawn: SpawnFn = (command, args) =>
  nodeSpawn(command, args, { stdio: ["pipe", "pipe", "pipe"] });

/** Events: "event" (CopydEvent), "state" (CopydState), "ready" (ReadyEvent), "exit" (code, signal). */
export class CopydProcess extends EventEmitter {
  private child: ChildLike | null = null;
  private rpc: Rpc | null = null;
  private current: CopydState = "stopped";
  private readyInfo: ReadyEvent | null = null;
  private delay: number;
  private restartTimer: ReturnType<typeof setTimeout> | null = null;
  private lastFatal: CopydEvent | null = null;
  private startedAt = 0;
  private readonly stderrTail: string[] = [];
  private readonly opts: Required<CopydProcessOptions>;

  constructor(options: CopydProcessOptions) {
    super();
    this.opts = {
      args: [],
      spawn: defaultSpawn,
      startTimeoutMs: 30_000,
      backoff: DEFAULT_BACKOFF,
      stopTimeoutMs: 10_000,
      ...options,
    };
    this.delay = this.opts.backoff.initialMs;
  }

  get state(): CopydState {
    return this.current;
  }

  /** The last `ready` line (protocol, version, home, spool), or null before the first start. */
  get info(): ReadyEvent | null {
    return this.readyInfo;
  }

  /** Recent stderr lines, for diagnostics. */
  get stderr(): string[] {
    return [...this.stderrTail];
  }

  /** Starts the helper (if needed) and resolves with its `ready` line. */
  async start(): Promise<ReadyEvent> {
    if (this.current === "ready" && this.readyInfo) return this.readyInfo;
    if (this.current !== "starting") this.launch();
    return this.waitForReady();
  }

  /** Sends one wah-copyd command. Rejects with CopydRequestError (`not_running` if stopped). */
  request<T = JsonObject>(cmd: string, params?: JsonObject, timeoutMs?: number): Promise<T> {
    if (!this.rpc || this.current !== "ready") {
      const error = new CopydRequestError("not_running", `wah-copyd is ${this.current}`);
      return Promise.reject(error);
    }
    return this.rpc.request<T>(cmd, params, timeoutMs);
  }

  /** Asks the helper to pause its jobs and exit; escalates to SIGTERM then SIGKILL. */
  async stop(): Promise<void> {
    this.clearRestart();
    const child = this.child;
    if (!child) {
      this.setState("stopped");
      return;
    }
    this.setState("stopping");
    const exited = new Promise<void>((resolve) => child.on("exit", () => resolve()));
    try {
      child.stdin?.write(`${JSON.stringify({ id: 0, cmd: "shutdown", params: {} })}\n`);
      child.stdin?.end();
    } catch {
      // stdin already closed: the signals below still apply.
    }
    if (await this.within(exited, this.opts.stopTimeoutMs)) return;
    child.kill("SIGTERM");
    if (await this.within(exited, this.opts.stopTimeoutMs)) return;
    child.kill("SIGKILL");
    await exited;
  }

  private within(promise: Promise<void>, ms: number): Promise<boolean> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve(false), ms);
      void promise.then(() => {
        clearTimeout(timer);
        resolve(true);
      });
    });
  }

  private setState(state: CopydState): void {
    if (state === this.current) return;
    this.current = state;
    this.emit("state", state);
  }

  private launch(): void {
    this.clearRestart();
    this.setState("starting");
    this.readyInfo = null;
    this.lastFatal = null;
    const child = this.opts.spawn(this.opts.binaryPath, this.opts.args);
    this.child = child;
    this.startedAt = Date.now();
    const rpc = createRpc((line) => {
      if (!child.stdin || child.stdin.destroyed) throw new Error("wah-copyd stdin is closed");
      child.stdin.write(`${line}\n`);
    });
    this.rpc = rpc;
    this.attachStreams(child, rpc);
    child.on("error", (error) => this.onExit(child, null, null, error));
    child.on("exit", (code, signal) => this.onExit(child, code, signal));
  }

  private attachStreams(child: ChildLike, rpc: Rpc): void {
    if (child.stdout) {
      readline.createInterface({ input: child.stdout }).on("line", (line) => {
        const event = rpc.handleLine(line);
        if (event) this.onEvent(event);
      });
    }
    if (child.stderr) {
      readline.createInterface({ input: child.stderr }).on("line", (line) => {
        this.stderrTail.push(line);
        if (this.stderrTail.length > STDERR_LINES) this.stderrTail.shift();
      });
    }
  }

  private onEvent(event: CopydEvent): void {
    if (event.event === "fatal") this.lastFatal = event;
    if (event.event === "ready") {
      this.readyInfo = event as ReadyEvent;
      this.setState("ready");
      this.emit("ready", this.readyInfo);
    }
    this.emit("event", event);
  }

  private onExit(child: ChildLike, code: number | null, signal: string | null, error?: Error) {
    if (child !== this.child) return; // a previous child, already handled
    this.child = null;
    this.rpc?.failAll("helper_exited", error?.message ?? `wah-copyd exited (${code ?? signal})`);
    this.rpc = null;
    this.emit("exit", code, signal);
    this.afterExit();
  }

  private afterExit(): void {
    if (this.current === "stopping" || this.current === "stopped") {
      this.setState("stopped");
    } else if (PERMANENT_FATALS.has(String(this.lastFatal?.code))) {
      this.setState("failed");
    } else {
      this.scheduleRestart();
    }
  }

  private scheduleRestart(): void {
    const { initialMs, maxMs, resetAfterMs } = this.opts.backoff;
    if (Date.now() - this.startedAt >= resetAfterMs) this.delay = initialMs;
    const wait = this.delay;
    this.delay = Math.min(this.delay * 2, maxMs);
    this.setState("restarting");
    this.restartTimer = setTimeout(() => this.launch(), wait);
  }

  private clearRestart(): void {
    if (this.restartTimer) clearTimeout(this.restartTimer);
    this.restartTimer = null;
  }

  private waitForReady(): Promise<ReadyEvent> {
    return new Promise((resolve, reject) => {
      const cleanup = () => {
        clearTimeout(timer);
        this.off("ready", onReady);
        this.off("event", onEvent);
      };
      const onReady = (info: ReadyEvent) => {
        cleanup();
        resolve(info);
      };
      const onEvent = (event: CopydEvent) => {
        if (event.event !== "fatal") return;
        cleanup();
        const code = typeof event.code === "string" ? event.code : "fatal";
        reject(new CopydRequestError(code, String(event.message ?? "wah-copyd failed to start")));
      };
      const timer = setTimeout(() => {
        cleanup();
        reject(new CopydRequestError("timeout", "wah-copyd did not become ready"));
      }, this.opts.startTimeoutMs);
      this.on("ready", onReady);
      this.on("event", onEvent);
    });
  }
}
