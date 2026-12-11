// Server URL rules and what changing it means. Electron-free so it can be tested.

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);

/**
 * The normalised URL, or throws. HTTPS everywhere (the session token and copy-agent key travel
 * with every request); plain HTTP only to this Mac, for a development server.
 */
export function checkServerUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new Error(`"${raw}" is not a URL`);
  }
  if (url.protocol === "https:") return trimmed;
  if (url.protocol === "http:" && LOCAL_HOSTS.has(url.hostname)) return trimmed;
  throw new Error("The server must use https:// (http:// only for 127.0.0.1 or localhost)");
}

export interface ServerChangeEffects {
  /** Forget the session token: it belongs to the old server. */
  clearSession(): void;
  /** Forget the copy-agent key: it was issued by the old server. */
  clearAgentKey(): void;
  stopEvents(): void;
  /** Hold the helper's spooled events until someone signs in to the new server. */
  pauseSender(): void;
}

/** Runs the effects when the effective server URL changed. Returns whether it did. */
export function onServerUrlChange(before: string, after: string, effects: ServerChangeEffects) {
  if (before === after) return false;
  effects.stopEvents();
  effects.pauseSender();
  effects.clearSession();
  effects.clearAgentKey();
  return true;
}
