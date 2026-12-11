import type { PlanAction, PlanLine } from "@/api/types";
import { basename } from "@/lib/textFilter";

/**
 * One selectable row of the plan preview. Copy rules apply per clip, so files the server groups
 * into a clip (`PlanLine.clip`) are one row keyed by the clip name; files without a clip are one
 * row each, keyed by their card-relative path.
 */
export interface PlanItem {
  /** Clip name, or the file's card-relative path when it has no clip. */
  key: string;
  clip: string | null;
  paths: string[];
  /** The files' action, or "mixed" when a clip's files differ. */
  action: PlanAction | "mixed";
  assetType: string;
  /** Strings the text filter searches: clip, paths and file names. */
  search: string[];
}

function fileItem(line: PlanLine): PlanItem {
  return {
    key: line.path,
    clip: null,
    paths: [line.path],
    action: line.action,
    assetType: line.asset_type,
    search: [line.path, basename(line.path)],
  };
}

function addToClip(item: PlanItem, line: PlanLine): void {
  item.paths.push(line.path);
  item.search.push(line.path, basename(line.path));
  if (item.action !== line.action) item.action = "mixed";
}

/** Plan lines → rows, in plan order (a clip sits where its first file is). O(lines). */
export function planItems(lines: readonly PlanLine[]): PlanItem[] {
  const items: PlanItem[] = [];
  const clips = new Map<string, PlanItem>();
  for (const line of lines) {
    const existing = line.clip === null ? undefined : clips.get(line.clip);
    if (existing) {
      addToClip(existing, line);
      continue;
    }
    const item = fileItem(line);
    if (line.clip !== null) {
      item.key = line.clip;
      item.clip = line.clip;
      item.search.push(line.clip);
      clips.set(line.clip, item);
    }
    items.push(item);
  }
  return items;
}
