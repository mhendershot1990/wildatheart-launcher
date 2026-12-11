import fs from "node:fs";
import path from "node:path";
import { app } from "electron";
import type { LauncherSettings } from "../shared/bridge";
import { checkServerUrl } from "./serverUrl";

const DEFAULTS: LauncherSettings = {
  serverUrl: "https://wah-db.local",
  workstationId: "",
  nasMountPath: "/Volumes/WAH-RAID",
  shuttleTemplate: "{project_code}/D{day:02}/{camera}/{roll}",
  resolveAppPath: "/Applications/DaVinci Resolve/DaVinci Resolve.app",
  useAsRenderNode: false,
  showInMenuBar: true,
  notifications: true,
};

function settingsFile(): string {
  return path.join(app.getPath("userData"), "settings.json");
}

function readStored(): LauncherSettings {
  try {
    const stored = JSON.parse(fs.readFileSync(settingsFile(), "utf8")) as Partial<LauncherSettings>;
    return { ...DEFAULTS, ...stored };
  } catch {
    return { ...DEFAULTS };
  }
}

/**
 * Development overrides (`npm run dev:local`): WAH_SERVER_URL and WAH_WORKSTATION_ID win over the
 * stored settings for this run only and are never written back. Ignored in the packaged app.
 */
function envOverrides(): Partial<LauncherSettings> {
  if (app.isPackaged) return {};
  const out: Partial<LauncherSettings> = {};
  if (process.env.WAH_SERVER_URL) out.serverUrl = checkServerUrl(process.env.WAH_SERVER_URL);
  if (process.env.WAH_WORKSTATION_ID) out.workstationId = process.env.WAH_WORKSTATION_ID;
  return out;
}

export function readSettings(): LauncherSettings {
  return { ...readStored(), ...envOverrides() };
}

/** Saves the patch (the IPC handler deals with a changed server: see serverUrl.ts). */
export function updateSettings(patch: Partial<LauncherSettings>): LauncherSettings {
  const next = { ...readStored(), ...patch };
  next.serverUrl = checkServerUrl(next.serverUrl);
  fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
  fs.writeFileSync(settingsFile(), JSON.stringify(next, null, 2));
  return readSettings();
}
