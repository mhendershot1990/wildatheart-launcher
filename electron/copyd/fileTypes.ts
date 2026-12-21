import type { ServerClient } from "./serverClient";

// The server's editable frame-sequence list (GET /api/v1/file-types, admin File types page),
// passed to wah-copyd's `scan`/`startJob` as `frameExtensions` so it groups image sequences the
// same way the server does: its metadata records are matched to the server's clips.

const TIMEOUT_MS = 5_000;

type Warn = (message: string) => void;

/**
 * The `frame` list, or undefined when it can't be read: then the param is left out and wah-copyd
 * uses its built-in default. Never throws; an offload must not be blocked by this.
 */
export async function frameExtensions(
  server: ServerClient,
  warn: Warn = console.warn,
): Promise<string[] | undefined> {
  const result = await server
    .call("GET", "/api/v1/file-types", { timeoutMs: TIMEOUT_MS })
    .catch((err: unknown) => ({ ok: false as const, status: 0, error: { message: String(err) } }));
  if (!result.ok) {
    warn(`File types not read (${result.error.message}); wah-copyd uses its default frame list`);
    return undefined;
  }
  const frame = (result.data as { frame?: unknown } | null)?.frame;
  if (Array.isArray(frame) && frame.every((e) => typeof e === "string")) return frame as string[];
  warn("File types response has no frame list; wah-copyd uses its default frame list");
  return undefined;
}

/** `params` plus `frameExtensions` when the list was read. */
export function withFrames<T extends object>(
  params: T,
  frames: string[] | undefined,
): T & { frameExtensions?: string[] } {
  return frames ? { ...params, frameExtensions: frames } : params;
}
