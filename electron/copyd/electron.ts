import { app, net } from "electron";
import { copydCandidates, locateCopyd } from "./locate";
import { CopydProcess } from "./process";
import { createServerClient, type ServerClient } from "./serverClient";
import { createCopydService, type CopydService } from "./service";

// The real (Electron) wiring: the helper that comes with the app, and server calls with the
// person's session.

export interface SessionAccess {
  /** Server root, e.g. "https://wah-db.local" (settings.serverUrl). */
  serverUrl: () => string;
  /** Workstation uuid for X-WAH-Workstation (settings.workstationId); "" if not set. */
  workstationId: () => string;
  /** The person's session token (credentials.readToken), or null when logged out. */
  sessionToken: () => string | null;
}

/** A ServerClient that sends the workstation header and `token()` as the bearer. */
export function electronServerClient(
  session: SessionAccess,
  token: () => string | null,
): ServerClient {
  return createServerClient({
    fetch: (url, init) => net.fetch(url, init),
    baseUrl: session.serverUrl,
    headers: () => {
      const headers: Record<string, string> = {};
      const workstation = session.workstationId();
      if (workstation) headers["X-WAH-Workstation"] = workstation;
      const bearer = token();
      if (bearer) headers.Authorization = `Bearer ${bearer}`;
      return headers;
    },
  });
}

/** Builds the service, or throws if the helper binary can't be found. Call after app ready. */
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
  return createCopydService(new CopydProcess({ binaryPath }));
}
