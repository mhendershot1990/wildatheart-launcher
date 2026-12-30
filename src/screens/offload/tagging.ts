import type { CopyRow, FileTag, KeepFolders } from "@/api/types";
import { ancestors } from "./planItems";

// The user's tags and paths. A tag sits on a source file or folder and covers what's below it;
// each detail comes from the longest path that sets it, as on the server (dev-docs/03).

export type Tags = Record<string, FileTag>;

const isSet = (value: unknown) => (Array.isArray(value) ? value.length > 0 : Boolean(value));

/** Drops the details that aren't set (the server sends them as null). */
const setDetails = (tag: FileTag | undefined): FileTag =>
  Object.fromEntries(Object.entries(tag ?? {}).filter(([, value]) => isSet(value)));

/** Changes these details on the tags of these paths; an empty one is removed. */
export function applyTag(tags: Tags, paths: readonly string[], details: FileTag): Tags {
  const next = { ...tags };
  for (const path of paths) {
    const tag = setDetails({ ...next[path], ...details });
    if (Object.keys(tag).length > 0) next[path] = tag;
    else delete next[path];
  }
  return next;
}

export function clearTags(tags: Tags, paths: readonly string[]): Tags {
  const gone = new Set(paths);
  return Object.fromEntries(Object.entries(tags).filter(([path]) => !gone.has(path)));
}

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
