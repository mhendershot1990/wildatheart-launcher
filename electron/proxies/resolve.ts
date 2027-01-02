import { type ChildProcess, spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import type { ProxySetup } from "../../shared/proxies";
import { resolveStatus } from "../resolveStatus";
import { readSettings } from "../settings";
import script from "./render.lua?raw";

// Starts DaVinci Resolve without a window and has it make files (dev-docs/20). render.lua runs in
// Resolve's own script runner, so nothing extra has to be installed.

export interface RenderClip {
  file: string;
  /** An image sequence, the way Resolve takes one. */
  sequence?: { FilePath: string; StartIndex: number; EndIndex: number };
  /** An empty folder for the file it makes. */
  folder: string;
}

export interface RenderJob {
  preset: string;
  /** Opened by name in the local library, or made when there is none. */
  project: string;
  clips: RenderClip[];
}

/** Per clip: the file that was made, null for sound without a picture, or why there is none. */
export type Made = { file: string | null } | { problem: string };

/** Someone opened Resolve: try again when it is closed. */
export class ResolveBusy extends Error {}

/** Where the local library keeps its render presets. */
const PRESETS_FILE = path.join(
  os.homedir(),
  "Library/Application Support/Blackmagic Design/DaVinci Resolve",
  "Resolve Project Library/Resolve Projects/Settings/DeliverPresetList.xml",
);
const QUIT_MS = 30_000;
const PRESET = /<DbKey>([^<]+)<\/DbKey>\s*<DbVal>\s*<SyRecordInfo/g;
const XML: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

/** The names in Resolve's preset file. Each preset has keys of its own, which are left out. */
export const presetNames = (xml: string): string[] =>
  [...xml.matchAll(PRESET)].map(([, name]) => name.replace(/&(\w+);/g, (all, c) => XML[c] ?? all));

export async function proxySetup(): Promise<ProxySetup> {
  const { installed, scripting } = await resolveStatus();
  const presets = fs.existsSync(PRESETS_FILE)
    ? presetNames(fs.readFileSync(PRESETS_FILE, "utf8"))
    : [];
  if (!installed) return { presets, problem: "DaVinci Resolve isn't installed on this Mac." };
  if (scripting.state === "off")
    return {
      presets,
      problem: "In Resolve, set Preferences, System, General, External scripting to Local.",
    };
  if (presets.length === 0)
    return { presets, problem: "Save a render preset in Resolve's local library first." };
  return { presets };
}

export const isResolveOpen = async () => (await resolveStatus()).running;

/** As a Lua table. JSON's text is also Lua's. */
export function toLua(value: unknown): string {
  if (Array.isArray(value)) return `{${value.map(toLua).join(", ")}}`;
  if (typeof value !== "object" || value === null) return JSON.stringify(value);
  const pairs = Object.entries(value).filter(([, v]) => v !== undefined);
  return `{${pairs.map(([key, v]) => `${key} = ${toLua(v)}`).join(", ")}}`;
}

/** Collects what the script says. */
function listen(clips: number, onProgress: (made: number) => void) {
  const made: Made[] = Array.from({ length: clips }, () => ({
    problem: "Resolve didn't get to it",
  }));
  let end: Error | null = new Error("Resolve stopped before it was done.");
  const words: Record<string, (first: string, second: string) => void> = {
    progress: (count) => onProgress(Number(count)),
    made: (number, file) => (made[Number(number) - 1] = { file }),
    skipped: (number) => (made[Number(number) - 1] = { file: null }),
    failed: (number, problem) => (made[Number(number) - 1] = { problem }),
    finished: () => (end = null),
    busy: () => (end = new ResolveBusy("Someone opened Resolve.")),
    error: (problem) => (end = new Error(problem)),
  };
  return {
    hear(line: string): void {
      const [mark, word, first = "", second = ""] = line.split("\t");
      if (mark === "RELAY") words[word]?.(first, second);
    },
    result(): Made[] {
      if (end) throw end;
      return made;
    },
  };
}

/** `runner` is Resolve's fuscript. It reaches any Resolve that is open; render.lua checks whose. */
export async function runScript(
  runner: string,
  job: RenderJob,
  onProgress: (made: number) => void,
  signal: AbortSignal,
): Promise<Made[]> {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "relay-"));
  const [jobFile, scriptFile] = ["job.lua", "render.lua"].map((name) => path.join(folder, name));
  fs.writeFileSync(jobFile, `return ${toLua(job)}`);
  fs.writeFileSync(scriptFile, script);
  const { hear, result } = listen(job.clips.length, onProgress);
  try {
    const child = spawn(runner, ["-q", "-l", "lua", scriptFile], {
      env: { ...process.env, RELAY_JOB: jobFile },
      stdio: ["ignore", "pipe", "ignore"],
      signal,
    });
    const exit = once(child, "close");
    exit.catch(() => undefined); // awaited below
    for await (const line of createInterface({ input: child.stdout })) hear(line);
    await exit;
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
  return result();
}

const hasEnded = (child: ChildProcess) => child.exitCode !== null || child.signalCode !== null;

/** It quits by itself after the script; otherwise it is closed. */
async function waitForQuit(resolve: ChildProcess, isStopped: boolean): Promise<void> {
  if (resolve.pid === undefined || hasEnded(resolve)) return;
  const ended = once(resolve, "exit");
  if (isStopped) resolve.kill();
  const timer = setTimeout(() => resolve.kill("SIGKILL"), QUIT_MS);
  await ended;
  clearTimeout(timer);
}

export async function renderInResolve(
  job: RenderJob,
  onProgress: (made: number) => void,
  signal: AbortSignal,
): Promise<Made[]> {
  const contents = path.join(readSettings().resolveAppPath, "Contents");
  const program = path.join(contents, "MacOS/Resolve");
  const ended = new AbortController();
  const resolve = spawn(program, ["-nogui"], { stdio: "ignore" });
  resolve.on("error", () => ended.abort());
  resolve.on("exit", () => setTimeout(() => ended.abort(), 2_000)); // the script ends first
  // At once, also when Relay quits
  signal.addEventListener("abort", () => resolve.kill(), { once: true });
  let isDone = false;
  try {
    const runner = path.join(contents, "Libraries/Fusion/fuscript");
    const made = await runScript(runner, job, onProgress, AbortSignal.any([signal, ended.signal]));
    isDone = true;
    return made;
  } catch (err) {
    if (ended.signal.aborted && !signal.aborted)
      throw new Error("Resolve closed by itself.", { cause: err });
    throw err;
  } finally {
    await waitForQuit(resolve, !isDone);
  }
}
