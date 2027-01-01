import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";
import type { EventStreamState, LauncherBridge, ServerEvent } from "../shared/bridge";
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
  copyd: {
    status: () => invoke("copyd:status"),
    scan: (mountPath) => invoke("copyd:scan", mountPath),
    scanInner: (scanId) => invoke("copyd:scan-inner", scanId),
    manifest: (scanId) => invoke("copyd:manifest", scanId),
    stage: (reg, scanId) => invoke("copyd:stage", reg, scanId),
    register: (reg, scanId) => invoke("copyd:register", reg, scanId),
    addJobs: (offloadUuid, body, scanId) => invoke("copyd:add-jobs", offloadUuid, body, scanId),
    discard: (scanId) => invoke("copyd:discard", scanId),
    withdraw: (offloadUuid) => invoke("copyd:withdraw", offloadUuid),
    checkTargets: (offloadUuid) => invoke("copyd:check-targets", offloadUuid),
    start: (offloadUuid, options) => invoke("copyd:start", offloadUuid, options),
    retry: (copyJobUuid, jobId, label) => invoke("copyd:retry", copyJobUuid, jobId, label),
    cancel: (offloadUuid, jobIds) => invoke("copyd:cancel", offloadUuid, jobIds),
    cancelJob: (copyJobUuid, jobIds) => invoke("copyd:cancel-job", copyJobUuid, jobIds),
    pause: (jobId) => invoke("copyd:pause", jobId),
    resume: (jobId) => invoke("copyd:resume", jobId),
    jobs: (limit) => invoke("copyd:jobs", limit),
    queue: () => invoke("copyd:queue"),
    moveJob: (jobId, direction) => invoke("copyd:move-job", jobId, direction),
    setAgentKey: (key) => invoke("copyd:set-agent-key", key),
    hasAgentKey: () => invoke("copyd:has-agent-key"),
    onEvent: (cb) => subscribe<CopydEvent>("copyd:event", cb),
    onStatus: (cb) => subscribe<CopydStatus>("copyd:status", cb),
  },
  copies: {
    start: (ask) => invoke("copies:start", ask),
    list: () => invoke("copies:list"),
    result: (jobId) => invoke("copies:result", jobId),
    cancel: (jobId) => invoke("copies:cancel", jobId),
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
  resolve: { status: () => invoke("resolve:status") },
};

contextBridge.exposeInMainWorld("launcher", launcher);
