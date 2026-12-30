import { app, BrowserWindow, dialog, ipcMain, shell } from "electron";
import type { ApiRequest, LauncherSettings } from "../shared/bridge";
import { currentSession, login, logout } from "./auth";
import { startEvents, stopEvents } from "./events";
import { apiRequest } from "./http";
import { clearAgentKey } from "./copyd/agentKey";
import { clearSession } from "./credentials";
import { afterLogin, onServerChanged, registerEngineIpc } from "./engine";
import { onServerUrlChange } from "./serverUrl";
import { resolveStatus } from "./resolveStatus";
import { readSettings, updateSettings } from "./settings";
import { connectedFolders, registerThisMac } from "./thisMac";
import { ejectVolume, listVolumes } from "./volumes";

function handle<A extends unknown[], R>(channel: string, fn: (...args: A) => R): void {
  ipcMain.handle(channel, (_event, ...args) => fn(...(args as A)));
}

function registerCore(): void {
  handle("app:version", () => app.getVersion());
  handle("settings:get", () => readSettings());
  handle("settings:update", (patch: Partial<LauncherSettings>) => {
    const before = readSettings().serverUrl;
    const next = updateSettings(patch);
    // The token and copy-agent key belong to the old server: never send them to the new one.
    onServerUrlChange(before, next.serverUrl, {
      clearSession,
      clearAgentKey,
      stopEvents,
      pauseSender: onServerChanged,
    });
    return next;
  });
  handle("auth:current", () => currentSession());
  handle("auth:login", async (username: string, password: string) => {
    const result = await login(username, password);
    if (result.ok) afterLogin();
    return result;
  });
  handle("auth:logout", async () => {
    stopEvents();
    await logout();
  });
  handle("this-mac:register", () => registerThisMac());
  handle("this-mac:connected", (folders: string[]) => connectedFolders(folders));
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
    const result = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options);
    return result.canceled ? null : (result.filePaths[0] ?? null);
  });
}

function registerIntegrations(): void {
  handle("resolve:status", () => resolveStatus());
  registerEngineIpc();
}

export function registerIpc(): void {
  registerCore();
  registerLocal();
  registerIntegrations();
}
