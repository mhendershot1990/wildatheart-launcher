import type { CopyRow, FileTag, KeepFolders, PlanPreview } from "@/api/types";
import { ancestors } from "./planItems";

// The user's tags and paths. A tag sits on a source file or folder and covers what's below it;
// each detail comes from the longest path that sets it, as on the server (dev-docs/03).

export type Tags = Record<string, FileTag>;

/** Adds these details to the tags of these paths; what a path already has otherwise stays. */
export function applyTag(tags: Tags, paths: readonly string[], details: FileTag): Tags {
  const next = { ...tags };
  for (const path of paths) next[path] = { ...next[path], ...details };
  return next;
}

export function clearTags(tags: Tags, paths: readonly string[]): Tags {
  const gone = new Set(paths);
  return Object.fromEntries(Object.entries(tags).filter(([path]) => !gone.has(path)));
}

/** Drops the details that aren't set (the server sends them as null). */
const setDetails = (tag: FileTag | undefined): FileTag =>
  Object.fromEntries(Object.entries(tag ?? {}).filter(([, value]) => value));

/** What applies to a path: its own tag over its folders'. */
export function effectiveTag(tags: Tags, path: string): FileTag {
  return [...ancestors(path), path].reduce<FileTag>(
    (all, p) => ({ ...all, ...setDetails(tags[p]) }),
    {},
  );
}

export const handPlaced = (tags: Tags, rows: readonly CopyRow[]) =>
  rows.length > 0 || Object.values(tags).some((tag) => tag.path_templates?.length);

const isRowFor = (row: CopyRow, assetType: string) =>
  row.match.asset_type === assetType && Object.values(row.match).filter(Boolean).length === 1;

/** Where a type's files go: one or more paths, or left where they are. */
export interface Place {
  path_templates?: string[];
  in_place?: boolean;
  keep?: KeepFolders;
}

export const placeOf = (rows: readonly CopyRow[], assetType: string) =>
  rows.find((row) => isRowFor(row, assetType));

/** `place` null: nothing picked for this type any more. */
export function setPlace(rows: readonly CopyRow[], assetType: string, place: Place | null) {
  const others = rows.filter((row) => !isRowFor(row, assetType));
  return place ? [...others, { match: { asset_type: assetType }, ...place }] : others;
}

export type Mark =
  { kind: "unplaced"; assetType: string } | { kind: "untagged" } | { kind: "clash" };

/** What the preview says about a file or folder, by path. */
export function planMarks(preview: PlanPreview | undefined): Map<string, Mark> {
  if (!preview) return new Map();
  const marks: Array<{ paths: string[]; mark: Mark }> = [
    ...[...preview.waiting, ...preview.unplaced].map(({ asset_type: assetType, paths }) => ({
      paths,
      mark: assetType ? ({ kind: "unplaced", assetType } as const) : UNTAGGED,
    })),
    { paths: preview.untagged, mark: UNTAGGED },
    ...preview.clashes.map(({ paths }) => ({ paths, mark: { kind: "clash" } as const })),
  ];
  return new Map(marks.flatMap(({ paths, mark }) => paths.map((path) => [path, mark] as const)));
}

const UNTAGGED: Mark = { kind: "untagged" };

/** A path's own mark, else that of a folder it is in. */
export function markFor(marks: Map<string, Mark>, path: string): Mark | undefined {
  const at = [path, ...ancestors(path)].find((p) => marks.has(p));
  return at === undefined ? undefined : marks.get(at);
}
