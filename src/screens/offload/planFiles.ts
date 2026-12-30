import type { PlanFiles, PlanPreview } from "@/api/types";
import { ancestors } from "./planItems";

// What the server makes of every file, looked up by path, for the lists on screen.

export type FileLookup = (path: string) => PlanFiles[];

/** The groups a file is in (one), or that a folder's files are in. */
export function fileLookup(files: readonly PlanFiles[]): FileLookup {
  const at = new Map<string, Set<PlanFiles>>();
  for (const group of files) {
    for (const path of group.paths) {
      for (const p of [path, ...ancestors(path)]) at.set(p, (at.get(p) ?? new Set()).add(group));
    }
  }
  // A whole folder is listed once, so what's in it goes by the nearest folder listed.
  return (path) => {
    const found = [path, ...ancestors(path).reverse()].find((p) => at.has(p));
    return found === undefined ? [] : [...at.get(found)!];
  };
}

/** One line of "what goes where": everything with the same tag that isn't skipped. */
export interface TagLine {
  /** null: no tag yet. */
  assetType: string | null;
  files: number;
  paths: string[];
  /** Files left where they are. */
  inPlace: number;
  /** Files with nowhere to go yet. */
  waiting: number;
}

const goesNowhere = (g: PlanFiles) => g.action !== "in_place" && g.path_templates.length === 0;

/** Untagged files last, else most files first. */
export function tagLines(preview: PlanPreview | undefined): TagLine[] {
  const lines = new Map<string | null, TagLine>();
  for (const g of preview?.files ?? []) {
    if (g.action === "skip") continue;
    const key = g.asset_type;
    const line = lines.get(key) ?? { assetType: key, files: 0, paths: [], inPlace: 0, waiting: 0 };
    line.files += g.file_count;
    line.paths = [...new Set([...line.paths, ...g.path_templates])];
    if (g.action === "in_place") line.inPlace += g.file_count;
    if (goesNowhere(g)) line.waiting += g.file_count;
    lines.set(key, line);
  }
  const last = (l: TagLine) => (l.assetType === null ? 1 : 0);
  return [...lines.values()].sort((a, b) => last(a) - last(b) || b.files - a.files);
}
