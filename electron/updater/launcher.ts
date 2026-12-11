import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { copyFromNas, type SoftwareRelease } from "./nas";
import {
  plistValue,
  teamIdentifier,
  unzip,
  UpdateRefused,
  verifyCodesign,
  type Exec,
} from "./verify";

// Launcher self-update (dev-docs/07 Software distribution): copy the promoted zip from the NAS,
// verify size + sha256 + signature + bundle id + version + signing team, unzip to a staging
// folder, and prepare a helper script that swaps the app once this process has quit.

export interface LauncherInstall {
  exec: Exec;
  /** The running bundle, e.g. "/Applications/Wild at Heart Launcher.app". */
  appBundle: string;
  bundleId: string;
  /** userData/updates: one sub-folder per version. */
  stagingRoot: string;
}

export interface StagedLauncher {
  version: string;
  /** The verified .app inside the staging folder. */
  stagedApp: string;
  /** The swap script to run after quit (see applyStagedLauncher). */
  script: string;
}

export const SWAP_SCRIPT = `#!/bin/bash
# Written by the Wild at Heart launcher. Waits for the launcher to quit, re-checks the staged
# app's signature, swaps it into place (rolling back if the move fails) and optionally relaunches.
set -u
PID="$1"; TARGET="$2"; STAGED="$3"; RELAUNCH="$4"
for _ in $(seq 1 600); do kill -0 "$PID" 2>/dev/null || break; sleep 0.5; done
if kill -0 "$PID" 2>/dev/null; then echo "launcher still running" >&2; exit 1; fi
/usr/bin/codesign --verify --deep --strict "$STAGED" || { echo "signature check failed" >&2; exit 1; }
BACKUP="$TARGET.wah-previous"
rm -rf "$BACKUP"
mv "$TARGET" "$BACKUP" || exit 1
if mv "$STAGED" "$TARGET"; then
  rm -rf "$BACKUP"
else
  mv "$BACKUP" "$TARGET"; echo "swap failed, previous version restored" >&2
fi
if [ "$RELAUNCH" = "1" ]; then /usr/bin/open "$TARGET"; fi
`;

/** The .app bundle that contains the running executable (…/X.app/Contents/MacOS/X). */
export function bundleOf(exePath: string): string {
  return path.resolve(exePath, "..", "..", "..");
}

function findApp(dir: string): string {
  const apps = fs.readdirSync(dir).filter((n) => n.endsWith(".app"));
  if (apps.length !== 1)
    throw new UpdateRefused(`Expected one .app in the zip, found ${apps.length}`);
  return path.join(dir, apps[0]);
}

async function checkBundle(install: LauncherInstall, app: string, version: string) {
  const plist = path.join(app, "Contents", "Info.plist");
  const id = await plistValue(install.exec, plist, "CFBundleIdentifier");
  if (id !== install.bundleId)
    throw new UpdateRefused(`Bundle id ${id} is not ${install.bundleId}`);
  const built = await plistValue(install.exec, plist, "CFBundleShortVersionString");
  if (built !== version)
    throw new UpdateRefused(`Zip holds version ${built}, server says ${version}`);
}

async function checkTeam(install: LauncherInstall, app: string): Promise<void> {
  const current = await teamIdentifier(install.exec, install.appBundle);
  if (!current) throw new UpdateRefused("This launcher isn't signed, so it can't verify updates");
  const staged = await teamIdentifier(install.exec, app);
  if (staged !== current) throw new UpdateRefused(`Signed by team ${staged}, expected ${current}`);
}

function clearStaging(root: string): void {
  const names = fs.existsSync(root) ? fs.readdirSync(root) : [];
  for (const name of names.filter((n) => n.startsWith("launcher-"))) {
    fs.rmSync(path.join(root, name), { recursive: true, force: true });
  }
}

function checkWritable(appBundle: string): void {
  try {
    fs.accessSync(path.dirname(appBundle), fs.constants.W_OK);
  } catch {
    throw new UpdateRefused(`No permission to replace ${appBundle}`);
  }
}

/** Copies, verifies and unpacks a launcher release. Throws UpdateRefused on any mismatch. */
export async function stageLauncher(
  install: LauncherInstall,
  release: SoftwareRelease,
  nasMount: string,
): Promise<StagedLauncher> {
  checkWritable(install.appBundle);
  const dir = path.join(install.stagingRoot, `launcher-${release.version}`);
  clearStaging(install.stagingRoot); // one staged launcher at a time
  try {
    const zip = await copyFromNas(release, nasMount, dir);
    await unzip(install.exec, zip, path.join(dir, "app"));
    fs.rmSync(zip, { force: true });
    const stagedApp = findApp(path.join(dir, "app"));
    await verifyCodesign(install.exec, stagedApp);
    await checkBundle(install, stagedApp, release.version);
    await checkTeam(install, stagedApp);
    const script = path.join(dir, "swap.sh");
    fs.writeFileSync(script, SWAP_SCRIPT, { mode: 0o700 });
    return { version: release.version, stagedApp, script };
  } catch (err) {
    fs.rmSync(dir, { recursive: true, force: true });
    throw err;
  }
}

export type SpawnDetached = (command: string, args: string[]) => void;

const spawnDetached: SpawnDetached = (command, args) => {
  spawn(command, args, { detached: true, stdio: "ignore" }).unref();
};

/** Starts the swap script; call from `will-quit`. The script waits for `pid` to exit. */
export function applyStagedLauncher(
  staged: StagedLauncher,
  appBundle: string,
  options: { pid: number; relaunch: boolean; spawn?: SpawnDetached },
): void {
  const run = options.spawn ?? spawnDetached;
  const relaunch = options.relaunch ? "1" : "0";
  run("/bin/bash", [staged.script, String(options.pid), appBundle, staged.stagedApp, relaunch]);
}
