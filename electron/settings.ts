import fs from "node:fs";
import path from "node:path";
import { app } from "electron";
import type { LauncherSettings } from "../shared/bridge";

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

export function readSettings(): LauncherSettings {
  try {
    const stored = JSON.parse(fs.readFileSync(settingsFile(), "utf8")) as Partial<LauncherSettings>;
    return { ...DEFAULTS, ...stored };
  } catch {
    return { ...DEFAULTS };
  }
}

export function updateSettings(patch: Partial<LauncherSettings>): LauncherSettings {
  const next = { ...readSettings(), ...patch };
  next.serverUrl = next.serverUrl.trim().replace(/\/+$/, "");
  fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
  fs.writeFileSync(settingsFile(), JSON.stringify(next, null, 2));
  return next;
}
