import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { readSettings } from "./settings";

// What this Mac can tell about DaVinci Resolve without talking to it. Nothing is started here.

const run = promisify(execFile);

/** Where Resolve keeps Preferences → System → General (plain `Key = value` lines). */
const CONFIG_DAT = path.join(
  os.homedir(),
  "Library/Preferences/Blackmagic Design/DaVinci Resolve/config.dat",
);

/**
 * `System.Scripting.Mode` is 0 for "None"; 1 and 2 are Local and Network (checked on Resolve
 * Studio 20.2). Blackmagic doesn't document the numbers, so anything else isn't taken as off.
 */
export const isScriptingOff = (configDat: string) =>
  /^\s*System\.Scripting\.Mode\s*=\s*0\s*$/m.test(configDat);

/** Whether this app bundle's Resolve is among the lines of `ps -axo args=`. */
export function isRunning(psLines: string[], appPath: string): boolean {
  const exe = path.join(appPath, "Contents/MacOS/Resolve");
  return psLines.some((line) => line.trim() === exe || line.trim().startsWith(`${exe} `));
}

export const isResolveInstalled = () =>
  fs.existsSync(path.join(readSettings().resolveAppPath, "Contents/MacOS/Resolve"));

export const isResolveScriptingOff = () =>
  fs.existsSync(CONFIG_DAT) && isScriptingOff(fs.readFileSync(CONFIG_DAT, "utf8"));

export async function isResolveOpen(): Promise<boolean> {
  const { stdout } = await run("/bin/ps", ["-axo", "args="], { maxBuffer: 16 * 1024 * 1024 });
  return isRunning(stdout.split("\n"), readSettings().resolveAppPath);
}
