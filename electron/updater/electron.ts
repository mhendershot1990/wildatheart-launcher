import fs from "node:fs";
import path from "node:path";
import { app } from "electron";
import type { SwapDecision, UpdaterStatus } from "../../shared/copyd";
import { electronServerClient, type SessionAccess } from "../copyd/electron";
import { unwrap, type ServerClient } from "../copyd/serverClient";
import { applyStagedLauncher, bundleOf, stageLauncher } from "./launcher";
import type { SoftwareRelease } from "./nas";
import { installedPluginVersion, installPlugin, PLUGINS_ROOT } from "./plugin";
import { createUpdater, type Updater } from "./updater";
import { defaultExec } from "./verify";

// The real (Electron) wiring for the updater. Only a packaged, signed app updates itself.

const BUNDLE_ID = "film.wildatheart.launcher"; // electron-builder.yml appId

/** Where this Mac has the production NAS, which holds the builds. */
async function nasFolder(server: ServerClient): Promise<string> {
  const answer = await server.call("GET", "/api/v1/workstation/mounts");
  const mounts = unwrap<Array<{ storage_root_key: string; mount_path: string }>>(answer, "Folders");
  const nas = mounts.find((m) => m.storage_root_key === "primary");
  if (!nas) throw new Error("set this Mac's NAS folder in Settings → This Mac");
  return nas.mount_path;
}

export function createElectronUpdater(
  access: SessionAccess,
  onStatus?: (status: UpdaterStatus) => void,
): Updater | null {
  if (!app.isPackaged) return null;
  const server = electronServerClient(access, access.sessionToken);
  const stagingRoot = path.join(app.getPath("userData"), "updates");
  const appBundle = bundleOf(app.getPath("exe"));
  const install = { exec: defaultExec, appBundle, bundleId: BUNDLE_ID, stagingRoot };
  const resolveInstalled = fs.existsSync(path.dirname(PLUGINS_ROOT));
  return createUpdater({
    fetchSoftware: async () =>
      unwrap<SoftwareRelease[]>(await server.call("GET", "/api/v1/software"), "Software list"),
    nasMountPath: () => nasFolder(server),
    launcher: {
      currentVersion: app.getVersion(),
      stage: (release, nas) => stageLauncher(install, release, nas),
    },
    plugin: resolveInstalled
      ? {
          installedVersion: () => installedPluginVersion(),
          install: (release, nas) =>
            installPlugin({ exec: defaultExec, stagingRoot }, release, nas),
        }
      : undefined,
    onStatus,
  });
}

export interface QuitDeps {
  /** Asked before the helper stops; see ./swapGuard. */
  canSwap: () => Promise<SwapDecision>;
  /** Stops wah-copyd (pauses running jobs). Runs after canSwap, on every quit. */
  stopHelper: () => Promise<void>;
  /** Called when a staged update is held back to a later quit. */
  onDeferred?: (reason: string) => void;
}

/**
 * Owns the quit sequence: ask the guard (while the helper still answers), stop the helper, then
 * swap in a staged launcher only if the guard allowed it. `relaunch()` quits now and reopens the
 * new version; it does nothing unless the guard allows the swap.
 */
export function installUpdateOnQuit(updater: Updater, deps: QuitDeps) {
  let relaunch = false;
  let decision: SwapDecision | null = null;
  let ready = false;
  const decide = async (): Promise<SwapDecision> => {
    const result = updater.staged ? await deps.canSwap() : { ok: false };
    if (!result.ok && result.reason) deps.onDeferred?.(result.reason);
    return result;
  };
  app.on("before-quit", (event) => {
    if (ready) return;
    event.preventDefault();
    void (async () => {
      decision ??= await decide().catch(() => ({ ok: false }));
      await deps.stopHelper().catch(() => undefined);
      ready = true;
      app.quit();
    })();
  });
  app.on("will-quit", () => {
    const staged = updater.staged;
    if (!staged || !decision?.ok) return;
    applyStagedLauncher(staged, bundleOf(app.getPath("exe")), { pid: process.pid, relaunch });
  });
  return {
    async relaunch(): Promise<SwapDecision> {
      if (!updater.staged) return { ok: false, reason: "no update is staged" };
      const result = await decide();
      if (!result.ok) return result;
      decision = result;
      relaunch = true;
      app.quit();
      return result;
    },
  };
}
