import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";
import type { EventStreamState, LauncherBridge, ServerEvent } from "../shared/bridge";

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
  events: {
    start: () => invoke("events:start"),
    stop: () => invoke("events:stop"),
    onEvent: (cb) => subscribe<ServerEvent>("events:event", cb),
    onState: (cb) => subscribe<EventStreamState>("events:state", cb),
  },
  volumes: {
    list: () => invoke("volumes:list"),
    eject: (mountPath) => invoke("volumes:eject", mountPath),
  },
  shell: {
    reveal: (path) => invoke("shell:reveal", path),
    chooseFolder: (defaultPath) => invoke("shell:choose-folder", defaultPath),
  },
  offshoot: {
    status: () => invoke("offshoot:status"),
    installHooks: () => invoke("offshoot:install-hooks"),
    setHookKey: (key) => invoke("offshoot:set-hook-key", key),
    startOffload: (req) => invoke("offshoot:start-offload", req),
    restartTransfer: (id) => invoke("offshoot:restart-transfer", id),
  },
  resolve: {
    openClip: (path) => invoke("resolve:open-clip", path),
    relinkProxies: (projectUuid) => invoke("resolve:relink-proxies", projectUuid),
  },
  card: { scan: (mountPath) => invoke("card:scan", mountPath) },
};

contextBridge.exposeInMainWorld("launcher", launcher);
