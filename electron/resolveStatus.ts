import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { ResolveLocalStatus, ScriptingState } from "../shared/bridge";
import { readSettings } from "./settings";

// What this Mac can tell about DaVinci Resolve without talking to it: the app bundle, its
// processes and the External scripting preference. Resolve itself is never started here, and
// nothing here encodes media (Resolve Studio is the only transcoder, run by wah-resolve-worker).

const run = promisify(execFile);

/** Where Resolve keeps Preferences → System → General (plain `Key = value` lines). */
export const CONFIG_DAT = path.join(
  os.homedir(),
  "Library/Preferences/Blackmagic Design/DaVinci Resolve/config.dat",
);

/**
 * `System.Scripting.Mode` in config.dat. 0 is "None"; 1 and 2 are Local and Network, both of
 * which let a script on this Mac connect (checked on Resolve Studio 20.2: mode 2 accepts a local
 * DaVinciResolveScript connection). Blackmagic doesn't document the numbers, so anything else, or
 * no line at all, is "unknown" rather than a guess.
 */
export function parseScriptingMode(configDat: string): {
  state: ScriptingState;
  mode: number | null;
} {
  const match = /^\s*System\.Scripting\.Mode\s*=\s*(\d+)\s*$/m.exec(configDat);
  if (!match) return { state: "unknown", mode: null };
  const mode = Number(match[1]);
  if (mode === 0) return { state: "off", mode };
  return { state: mode === 1 || mode === 2 ? "on" : "unknown", mode };
}

/** Resolve's main process for this app bundle, from `ps -axo args=` lines. */
export function findResolve(psLines: string[], appPath: string) {
  const exe = path.join(appPath, "Contents/MacOS/Resolve");
  const line = psLines.find((l) => l.trim() === exe || l.trim().startsWith(`${exe} `));
  return { running: line !== undefined, headless: line?.includes(" -nogui") ?? false };
}

/** The headless worker (server/workers/resolve) running on this Mac. */
export function findWorker(psLines: string[]): boolean {
  return psLines.some((l) => /(^|[/\s])wah-resolve-worker(\s|$)/.test(l));
}

async function bundleInfo(appPath: string) {
  try {
    const plist = path.join(appPath, "Contents/Info.plist");
    const { stdout } = await run("/usr/bin/plutil", ["-convert", "json", "-o", "-", plist]);
    const info = JSON.parse(stdout) as Record<string, unknown>;
    const text = (key: string) => (typeof info[key] === "string" ? (info[key] as string) : null);
    return {
      installed: true,
      version: text("CFBundleShortVersionString"),
      build: text("CFBundleVersion"),
    };
  } catch {
    return { installed: false, version: null, build: null };
  }
}

async function processes(): Promise<string[]> {
  const { stdout } = await run("/bin/ps", ["-axo", "args="], { maxBuffer: 16 * 1024 * 1024 });
  return stdout.split("\n");
}

async function scripting() {
  try {
    return { ...parseScriptingMode(await fs.readFile(CONFIG_DAT, "utf8")), file: CONFIG_DAT };
  } catch {
    return { state: "unknown" as const, mode: null, file: null };
  }
}

export async function resolveStatus(): Promise<ResolveLocalStatus> {
  const appPath = readSettings().resolveAppPath;
  const [bundle, ps, prefs] = await Promise.all([bundleInfo(appPath), processes(), scripting()]);
  return {
    checkedAt: new Date().toISOString(),
    appPath,
    ...bundle,
    ...findResolve(ps, appPath),
    scripting: prefs,
    workerRunning: findWorker(ps),
  };
}
