import fs from "node:fs";
import path from "node:path";
import { app } from "electron";
import { electronServerClient, type SessionAccess } from "../copyd/electron";
import { unwrap } from "../copyd/serverClient";
import { applyStagedLauncher, bundleOf, stageLauncher } from "./launcher";
import type { SoftwareRelease } from "./nas";
import { installedPluginVersion, installPlugin, PLUGINS_ROOT } from "./plugin";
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

/**
 * Swaps in a staged launcher when the app quits. `relaunch()` (e.g. after the user agreed to
 * "Restart to update" while no offload is running) quits now and reopens the new version.
 */
export function installUpdateOnQuit(updater: Updater) {
  let relaunch = false;
  app.on("will-quit", () => {
    const staged = updater.staged;
    if (!staged) return;
    applyStagedLauncher(staged, bundleOf(app.getPath("exe")), { pid: process.pid, relaunch });
  });
  return {
    relaunch(): void {
      if (!updater.staged) return;
      relaunch = true;
      app.quit();
    },
  };
}
