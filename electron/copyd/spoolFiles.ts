import fs from "node:fs";
import path from "node:path";
import type { SpoolEnvelope } from "./types";

// wah-copyd's spool directory (EventSpool.swift): `<epoch-ms>-<spool_id>.json`, written with
// temp file + rename, so a plain lexical sort is chronological and a listed file is complete.

export const REJECTED_DIR = "rejected";

/** Spool files waiting to be sent, oldest first (same rule as EventSpool.pending()). */
export function pendingSpoolFiles(dir: string): string[] {
  let names: string[];
  try {
    names = fs.readdirSync(dir);
  } catch {
    return [];
  }
  return names
    .filter((n) => n.endsWith(".json") && !n.startsWith("."))
    .sort()
    .map((n) => path.join(dir, n));
}

export function readEnvelope(file: string): SpoolEnvelope {
  const value = JSON.parse(fs.readFileSync(file, "utf8")) as Partial<SpoolEnvelope>;
  if (typeof value.spool_id !== "string" || typeof value.type !== "string") {
    throw new Error("not a wah-copyd spool envelope");
  }
  if (!value.payload || typeof value.payload !== "object") value.payload = {};
  return value as SpoolEnvelope;
}

/**
 * Moves a file the server refused for good (validation error) out of the queue, so one bad
 * event can't block every later one. Kept, with the reason, for a human to look at.
 */
export function quarantine(file: string, reason: string): string {
  const dir = path.join(path.dirname(file), REJECTED_DIR);
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, path.basename(file));
  fs.renameSync(file, target);
  fs.writeFileSync(`${target}.reason.txt`, `${new Date().toISOString()} ${reason}\n`);
  return target;
}
