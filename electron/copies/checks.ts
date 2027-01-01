import fs from "node:fs";
import path from "node:path";
import type { CopyRequest } from "../../shared/copies";

// What must be true before anything is copied.

/** Finder makes these by itself, so a folder with only this counts as empty. */
const IGNORED = new Set([".DS_Store"]);

export function realFolder(folder: string): string {
  try {
    const real = fs.realpathSync.native(folder);
    if (fs.statSync(real).isDirectory()) return real;
  } catch {
    // Said below.
  }
  throw new Error(`Can't open ${folder}. Is the drive connected?`);
}

function checkName(name: string): string {
  const clean = name.trim();
  if (!clean || clean.startsWith(".") || /[/:]/.test(clean)) {
    throw new Error("Give the folder a name without / or : that doesn't start with a dot.");
  }
  return clean;
}

function isInside(folder: string, parent: string): boolean {
  const way = path.relative(parent, folder);
  return way !== ".." && !way.startsWith("../");
}

export function checkTarget(target: string, source: string): void {
  if (isInside(target, source)) {
    throw new Error("A folder can't be copied into itself. Choose another destination.");
  }
  if (!fs.existsSync(target)) return;
  const isEmpty =
    fs.statSync(target).isDirectory() && fs.readdirSync(target).every((n) => IGNORED.has(n));
  if (!isEmpty) throw new Error(`${target} already exists. Choose another name.`);
}

/** The source, and the new folder in each destination. */
export function checkFolders(ask: CopyRequest): { source: string; targets: string[] } {
  const source = realFolder(ask.source);
  const name = checkName(ask.name);
  const targets = ask.destinations.map((folder) => path.join(realFolder(folder), name));
  if (targets.length === 0) throw new Error("Choose where to copy to.");
  if (new Set(targets).size < targets.length) throw new Error("A destination is listed twice.");
  targets.forEach((target) => checkTarget(target, source));
  return { source, targets };
}

/** The folder itself, or the closest one above it that exists. */
function existing(folder: string): string {
  return fs.existsSync(folder) ? folder : existing(path.dirname(folder));
}

/** Copies to the same drive share its free space. */
export function checkSpace(copies: { target: string; bytes: number }[]): void {
  const needed = new Map<number, number>();
  for (const { target, bytes } of copies) {
    const folder = existing(path.dirname(target));
    const drive = fs.statSync(folder).dev;
    needed.set(drive, (needed.get(drive) ?? 0) + bytes);
    const { bavail, bsize } = fs.statfsSync(folder);
    if (needed.get(drive)! > bavail * bsize) throw new Error(`Not enough space in ${folder}.`);
  }
}
