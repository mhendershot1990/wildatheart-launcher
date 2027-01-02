import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";
import type { EventStreamState, LauncherBridge } from "../shared/bridge";
import type { CopydEvent, CopydStatus, UpdaterStatus } from "../shared/copyd";

const invoke = (channel: string, ...args: unknown[]) => ipcRenderer.invoke(channel, ...args);

function subscribe<T>(channel: string, cb: (value: T) => void) {
  const listener = (_event: IpcRendererEvent, value: T) => cb(value);
  ipcRenderer.on(channel, listener);
  return () => {
    ipcRenderer.off(channel, listener);
  };
}

const launcher: LauncherBridge = {
  platform: process.platform,
  getVersion: () => invoke("app:version"),
  settings: {
    get: () => invoke("settings:get"),
    update: (patch) => invoke("settings:update", patch),
  },
  auth: {
    current: () => invoke("auth:current"),
    login: (username, password) => invoke("auth:login", username, password),
    logout: () => invoke("auth:logout"),
  },
  api: { request: (req) => invoke("api:request", req) },
  thisMac: {
    register: () => invoke("this-mac:register"),
    connected: (folders) => invoke("this-mac:connected", folders),
  },
  events: {
    start: () => invoke("events:start"),
    stop: () => invoke("events:stop"),
    onState: (cb) => subscribe<EventStreamState>("events:state", cb),
  },
  shell: {
    reveal: (path) => invoke("shell:reveal", path),
    chooseFolder: (defaultPath) => invoke("shell:choose-folder", defaultPath),
  },
  copyd: {
    status: () => invoke("copyd:status"),
    onEvent: (cb) => subscribe<CopydEvent>("copyd:event", cb),
    onStatus: (cb) => subscribe<CopydStatus>("copyd:status", cb),
  },
  copies: {
    start: (ask) => invoke("copies:start", ask),
    list: () => invoke("copies:list"),
    result: (jobId) => invoke("copies:result", jobId),
    cancel: (jobId) => invoke("copies:cancel", jobId),
    pause: (jobId) => invoke("copies:pause", jobId),
    resume: (jobId) => invoke("copies:resume", jobId),
    retry: (jobId) => invoke("copies:retry", jobId),
    folders: (source) => invoke("copies:folders", source),
    target: (ask) => invoke("copies:target", ask),
    startOnServer: (asks) => invoke("copies:startOnServer", asks),
    registration: (jobId) => invoke("copies:registration", jobId),
    registerAgain: (jobId) => invoke("copies:registerAgain", jobId),
    proxySetup: () => invoke("copies:proxySetup"),
    proxyState: (jobId) => invoke("copies:proxyState", jobId),
    makeAgain: (jobId) => invoke("copies:makeAgain", jobId),
    stopMaking: (jobId) => invoke("copies:stopMaking", jobId),
  },
  updater: {
    status: () => invoke("updater:status"),
    check: () => invoke("updater:check"),
    relaunch: () => invoke("updater:relaunch"),
    onStatus: (cb) => subscribe<UpdaterStatus>("updater:status", cb),
  },
};

contextBridge.exposeInMainWorld("launcher", launcher);
