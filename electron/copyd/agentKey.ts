import fs from "node:fs";
import path from "node:path";
import { app, safeStorage } from "electron";

// The workstation's `copy_agent` API key (scope hooks:transfer, bound to this workstation;
// dev-docs/07 "Copy agent"). Encrypted with safeStorage like the session token, so the spool
// sender keeps working while nobody is logged in. Never sent to the renderer.

const keyFile = () => path.join(app.getPath("userData"), "copy-agent-key.bin");

export function saveAgentKey(key: string): void {
  if (!/^wah_\S+$/.test(key.trim())) throw new Error("That is not a wah_ API key");
  if (!safeStorage.isEncryptionAvailable()) throw new Error("Keychain encryption is not available");
  fs.mkdirSync(path.dirname(keyFile()), { recursive: true });
  fs.writeFileSync(keyFile(), safeStorage.encryptString(key.trim()), { mode: 0o600 });
}

export function readAgentKey(): string | null {
  try {
    return safeStorage.decryptString(fs.readFileSync(keyFile()));
  } catch {
    return null;
  }
}

export function hasAgentKey(): boolean {
  return fs.existsSync(keyFile());
}

export function clearAgentKey(): void {
  fs.rmSync(keyFile(), { force: true });
}
