import { app, BrowserWindow, dialog, ipcMain, shell } from "electron";
import type { ApiRequest, LauncherSettings, OffloadStartRequest } from "../shared/bridge";
import { currentSession, login, logout } from "./auth";
import { startEvents, stopEvents } from "./events";
import { apiRequest } from "./http";
import { card, offshoot, resolve } from "./integrations";
import { readSettings, updateSettings } from "./settings";
import { ejectVolume, listVolumes } from "./volumes";

function handle<A extends unknown[], R>(channel: string, fn: (...args: A) => R): void {
  ipcMain.handle(channel, (_event, ...args) => fn(...(args as A)));
}

function registerCore(): void {
  handle("app:version", () => app.getVersion());
  handle("settings:get", () => readSettings());
  handle("settings:update", (patch: Partial<LauncherSettings>) => updateSettings(patch));
  handle("auth:current", () => currentSession());
  handle("auth:login", (username: string, password: string) => login(username, password));
  handle("auth:logout", async () => {
    stopEvents();
    await logout();
  });
  handle("api:request", (req: ApiRequest) => apiRequest(req));
  ipcMain.handle("events:start", (event) => startEvents(event.sender));
  handle("events:stop", () => stopEvents());
}

function registerLocal(): void {
  handle("volumes:list", () => listVolumes());
  handle("volumes:eject", (mountPath: string) => ejectVolume(mountPath));
  handle("shell:reveal", (path: string) => shell.showItemInFolder(path));
  ipcMain.handle("shell:choose-folder", async (event, defaultPath?: string) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const options = { defaultPath, properties: ["openDirectory" as const] };
    const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
    return result.canceled ? null : (result.filePaths[0] ?? null);
  });
}

function registerIntegrations(): void {
  handle("offshoot:status", offshoot.status);
  handle("offshoot:install-hooks", offshoot.installHooks);
  handle("offshoot:set-hook-key", offshoot.setHookKey);
  handle("offshoot:start-offload", (_req: OffloadStartRequest) => offshoot.startOffload());
  handle("offshoot:restart-transfer", offshoot.restartTransfer);
  handle("resolve:open-clip", resolve.openClip);
  handle("resolve:relink-proxies", resolve.relinkProxies);
  handle("card:scan", card.scan);
}

export function registerIpc(): void {
  registerCore();
  registerLocal();
  registerIntegrations();
}
