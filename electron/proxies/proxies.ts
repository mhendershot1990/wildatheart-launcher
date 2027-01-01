import fs from "node:fs";
import path from "node:path";
import type { ProxyChoice, ProxyState } from "../../shared/proxies";
import type { ServerClient } from "../copyd/serverClient";
import type { Footage } from "./footage";
import { makeMissing, type MakeJob } from "./make";
import { NotNow } from "./onServer";
import { type renderInResolve, ResolveBusy } from "./resolve";

// The copies that want proxies, made one copy at a time when Resolve is closed (dev-docs/20).
// The list is kept in a file, so it goes on after a restart.

interface Entry extends Omit<MakeJob, "jobId"> {
  serverUrl: string;
  state: ProxyState;
}

export interface ProxiesDeps {
  server: ServerClient;
  serverUrl: () => string;
  isResolveOpen: () => Promise<boolean>;
  render: typeof renderInResolve;
  file: string;
}

const RESOLVE_IS_OPEN = "Waiting for Resolve to close";
const STOPPED: ProxyState = { state: "failed", problem: "Stopped." };

function readEntries(file: string): Record<string, Entry> {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, Entry>;
  } catch {
    return {};
  }
}

function afterMaking(entry: Entry, problems: string[]): ProxyState {
  if (problems.length === 0)
    return { state: "done", files: entry.items.filter((item) => item.asset).length };
  const more = problems.length > 1 ? ` And ${problems.length - 1} more.` : "";
  return { state: "failed", problem: `${problems[0]}.${more}` };
}

function afterError(err: unknown): ProxyState {
  if (err instanceof NotNow) return { state: "waiting", note: err.message };
  if (err instanceof ResolveBusy) return { state: "waiting", note: RESOLVE_IS_OPEN };
  return { state: "failed", problem: err instanceof Error ? err.message : String(err) };
}

export function createProxies({ server, serverUrl, isResolveOpen, render, file }: ProxiesDeps) {
  const entries = readEntries(file);
  let current: { jobId: string; stop: AbortController } | null = null;
  let isBusy = false;
  let isQuitting = false;

  function save(): void {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(`${file}.new`, JSON.stringify(entries));
    fs.renameSync(`${file}.new`, file);
  }

  function setState(entry: Entry, state: ProxyState): void {
    entry.state = state;
    save();
  }

  async function make(jobId: string, entry: Entry): Promise<void> {
    const stop = new AbortController();
    current = { jobId, stop };
    const onProgress = (made: number, total: number) =>
      setState(entry, { state: "making", made, total });
    try {
      const deps = { server, render, save, onProgress, signal: stop.signal };
      setState(entry, afterMaking(entry, await makeMissing({ ...entry, jobId }, deps)));
    } catch (err) {
      // When Relay quits, it stays "making" and goes on next time.
      if (!isQuitting) setState(entry, stop.signal.aborted ? STOPPED : afterError(err));
    } finally {
      current = null;
    }
  }

  const isWaiting = ({ state: { state }, serverUrl: url }: Entry) =>
    (state === "waiting" || state === "making") && url === serverUrl();

  async function makeWaiting(): Promise<void> {
    for (const [jobId, entry] of Object.entries(entries)) {
      if (isQuitting || !isWaiting(entry)) continue;
      if (!(await isResolveOpen())) await make(jobId, entry);
      else setState(entry, { state: "waiting", note: RESOLVE_IS_OPEN });
    }
  }

  /** Called every so often; does nothing while it is at it. */
  async function work(): Promise<void> {
    if (isBusy) return;
    isBusy = true;
    await makeWaiting().finally(() => (isBusy = false));
  }

  return {
    work,
    /** A copy's clips are registered. Asking twice about one copy changes nothing. */
    add(jobId: string, home: string, choice: ProxyChoice, footage: Footage[]): void {
      if (entries[jobId]) return;
      const state: ProxyState = { state: "waiting" };
      entries[jobId] = { serverUrl: serverUrl(), home, choice, items: footage, state };
      save();
      void work();
    },
    proxyState: (jobId: string): ProxyState | null => entries[jobId]?.state ?? null,
    makeAgain(jobId: string): void {
      setState(entries[jobId], { state: "waiting" });
      void work();
    },
    stopMaking(jobId: string): void {
      if (current?.jobId === jobId) current.stop.abort();
      else setState(entries[jobId], STOPPED);
    },
    /** Relay quits, and the Resolve it started with it. */
    quit(): void {
      isQuitting = true;
      current?.stop.abort();
    },
  };
}
