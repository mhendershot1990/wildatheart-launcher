import { basename } from "@/lib/textFilter";
import type { ManifestFile } from "../../../shared/copyd";

/**
 * One selectable row of the wizard's file list. Files wah-copyd groups into a clip (RED clips,
 * image sequences) are one row, since the server copies or skips a clip whole; other files are
 * one row each, keyed by their card-relative path.
 */
export interface PlanItem {
  /** `<folder>/<clip>` for a clip, else the file's card-relative path. */
  key: string;
  clip: string | null;
  paths: string[];
  bytes: number;
  kind: string;
  /** Strings the text filter searches: clip, paths and file names. */
  search: string[];
}

export const dirname = (path: string) => path.slice(0, Math.max(path.lastIndexOf("/"), 0));

function fileItem(file: ManifestFile): PlanItem {
  return {
    key: file.path,
    clip: null,
    paths: [file.path],
    bytes: file.size,
    kind: file.kind ?? "other",
    search: [file.path, basename(file.path)],
  };
}

/** Manifest files → rows, in manifest order (a clip sits where its first file is). O(files). */
export function planItems(files: readonly ManifestFile[]): PlanItem[] {
  const items: PlanItem[] = [];
  const clips = new Map<string, PlanItem>();
  for (const file of files) {
    const dir = dirname(file.path);
    const clipKey = file.clip ? (dir ? `${dir}/${file.clip}` : file.clip) : null;
    const existing = clipKey === null ? undefined : clips.get(clipKey);
    if (existing) {
      existing.paths.push(file.path);
      existing.search.push(file.path, basename(file.path));
      existing.bytes += file.size;
      continue;
    }
    const item = fileItem(file);
    if (clipKey !== null) {
      Object.assign(item, { key: clipKey, clip: file.clip });
      item.search.push(file.clip!);
      clips.set(clipKey, item);
    }
    items.push(item);
  }
  return items;
}

/** `a/b/c.mov` → `a`, `a/b`. */
export function ancestors(path: string): string[] {
  const out: string[] = [];
  for (let i = path.indexOf("/"); i !== -1; i = path.indexOf("/", i + 1))
    out.push(path.slice(0, i));
  return out;
}

/** Files per folder (every ancestor of every path). */
function folderCounts(paths: Iterable<string>): Map<string, number> {
  const counts = new Map<string, number>();
  for (const path of paths) {
    for (const dir of ancestors(path)) counts.set(dir, (counts.get(dir) ?? 0) + 1);
  }
  return counts;
}

/**
 * The skipped rows as the server's `exclude` list: card-relative paths, with a folder whose
 * files are all skipped sent as that one folder (the server takes 10,000 entries at most).
 */
export function excludePaths(items: readonly PlanItem[], excluded: ReadonlySet<string>): string[] {
  if (excluded.size === 0) return [];
  const all = items.flatMap((i) => i.paths);
  const out = items.filter((i) => excluded.has(i.key)).flatMap((i) => i.paths);
  const total = folderCounts(all);
  const left = folderCounts(out);
  const full = (dir: string) => left.get(dir) === total.get(dir);
  const result = new Set<string>();
  for (const path of out) result.add(ancestors(path).find(full) ?? path);
  return [...result];
}
