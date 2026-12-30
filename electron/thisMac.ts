import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import { promisify } from "node:util";
import type { ApiResult } from "../shared/bridge";
import { apiRequest } from "./http";
import { readSettings, updateSettings } from "./settings";

// This Mac on the server: it adds itself at sign-in, so nobody types an id.

const run = promisify(execFile);

/** The name in System Settings → Sharing, e.g. "Edit Bay 2". */
async function computerName(): Promise<string> {
  const name = await run("/usr/sbin/scutil", ["--get", "ComputerName"]).catch(() => null);
  return name?.stdout.trim() || os.hostname();
}

/** Sends again without the stored id if this server doesn't know it (a new or reset server). */
export async function withKnownMac(send: () => Promise<ApiResult>): Promise<ApiResult> {
  const result = await send();
  if (result.ok || result.error.code !== "unknown_workstation") return result;
  updateSettings({ workstationId: "" });
  return send();
}

export async function registerThisMac(): Promise<ApiResult> {
  const body = { hostname: os.hostname(), display_name: await computerName(), os: "macos" };
  const result = await withKnownMac(() =>
    apiRequest({ method: "POST", path: "/workstation", body }),
  );
  if (!result.ok) return result;
  const { uuid } = result.data as { uuid: string };
  if (uuid !== readSettings().workstationId) updateSettings({ workstationId: uuid });
  return result;
}

export async function connectedFolders(folders: string[]): Promise<string[]> {
  const found = await Promise.all(
    folders.map((folder) =>
      fs.stat(folder).then(
        (stats) => stats.isDirectory(),
        () => false,
      ),
    ),
  );
  return folders.filter((_, i) => found[i]);
}
