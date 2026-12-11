import path from "node:path";
import { app, net } from "electron";
import { readToken } from "../credentials";
import { readSettings } from "../settings";
import { readAgentKey } from "./agentKey";
import { copydCandidates, locateCopyd } from "./locate";
import { CopydProcess } from "./process";
import { createServerClient } from "./serverClient";
import { createCopydService, type CopydService } from "./service";

// The real (Electron) wiring for createCopydService. Call once from main.ts after app is ready.

function workstationHeaders(token: string | null): Record<string, string> {
  const headers: Record<string, string> = {};
  const { workstationId } = readSettings();
  if (workstationId) headers["X-WAH-Workstation"] = workstationId;
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

function client(token: () => string | null, timeoutMs: number) {
  return createServerClient({
    fetch: (url, init) => net.fetch(url, init),
    baseUrl: () => readSettings().serverUrl,
    headers: () => workstationHeaders(token()),
    defaultTimeoutMs: timeoutMs,
  });
}

/** Builds the service, or throws if the helper binary can't be found. */
export function createElectronCopydService(): CopydService {
  const input = {
    isPackaged: app.isPackaged,
    resourcesPath: process.resourcesPath,
    appPath: app.getAppPath(),
  };
  const binaryPath = locateCopyd(input);
  if (!binaryPath) {
    throw new Error(`wah-copyd not found (looked in ${copydCandidates(input).join(", ")})`);
  }
  return createCopydService({
    process: new CopydProcess({ binaryPath }),
    server: client(readToken, 30_000),
    // copy_agent key when set up (works with nobody logged in), else the person's session.
    hookServer: client(() => readAgentKey() ?? readToken(), 30_000),
    planDir: path.join(app.getPath("userData"), "copyd-plans"),
  });
}
