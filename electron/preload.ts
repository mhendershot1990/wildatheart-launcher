import { contextBridge, ipcRenderer } from "electron";

const launcher = {
  platform: process.platform,
  getVersion: (): Promise<string> => ipcRenderer.invoke("app:version"),
};

contextBridge.exposeInMainWorld("launcher", launcher);

export type LauncherBridge = typeof launcher;
