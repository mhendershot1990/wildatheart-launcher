import fs from "node:fs";
import path from "node:path";
import { app, safeStorage } from "electron";
import type { SessionInfo } from "../shared/bridge";

// The session token is encrypted with safeStorage (macOS Keychain) and never sent to the renderer.

const tokenFile = () => path.join(app.getPath("userData"), "session.bin");
const infoFile = () => path.join(app.getPath("userData"), "session.json");

export function saveSession(token: string, info: SessionInfo): void {
  if (!safeStorage.isEncryptionAvailable()) throw new Error("Keychain encryption is not available");
  fs.mkdirSync(app.getPath("userData"), { recursive: true });
  fs.writeFileSync(tokenFile(), safeStorage.encryptString(token), { mode: 0o600 });
  fs.writeFileSync(infoFile(), JSON.stringify(info), { mode: 0o600 });
}

export function readToken(): string | null {
  try {
    return safeStorage.decryptString(fs.readFileSync(tokenFile()));
  } catch {
    return null;
  }
}

export function readSessionInfo(): SessionInfo | null {
  try {
    const info = JSON.parse(fs.readFileSync(infoFile(), "utf8")) as SessionInfo;
    return new Date(info.expires_at) > new Date() ? info : null;
  } catch {
    return null;
  }
}

export function updateSessionInfo(patch: Partial<SessionInfo>): void {
  const current = readSessionInfo();
  if (current)
    fs.writeFileSync(infoFile(), JSON.stringify({ ...current, ...patch }), { mode: 0o600 });
}

export function clearSession(): void {
  fs.rmSync(tokenFile(), { force: true });
  fs.rmSync(infoFile(), { force: true });
}
