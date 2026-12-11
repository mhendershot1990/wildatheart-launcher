import fs from "node:fs";
import path from "node:path";
import { app } from "electron";
import { electronServerClient, type SessionAccess } from "../copyd/electron";
import { unwrap } from "../copyd/serverClient";
import { applyStagedLauncher, bundleOf, stageLauncher } from "./launcher";
import type { SoftwareRelease } from "./nas";
import { installedPluginVersion, installPlugin, PLUGINS_ROOT } from "./plugin";
import type { SwapDecision } from "./swapGuard";
import { createUpdater, type Updater, type UpdaterStatus } from "./updater";
import { defaultExec } from "./verify";

// The real (Electron) wiring for the updater. Only a packaged, signed app updates itself.

const BUNDLE_ID = "film.wildatheart.launcher"; // electron-builder.yml appId

export interface UpdaterAccess extends SessionAccess {
  /** This workstation's NAS mount (settings.nasMountPath). */
  nasMountPath: () => string;
}

export function createElectronUpdater(
  access: UpdaterAccess,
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
    nasMountPath: access.nasMountPath,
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
