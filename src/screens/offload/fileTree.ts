import { ancestors, dirname, type PlanItem } from "./planItems";

// The scanned files as a folder tree. A clip of several files (RED, image sequences) is one row.

export interface FolderNode {
  path: string;
  folders: FolderNode[];
  items: PlanItem[];
  files: number;
  bytes: number;
}

export interface TreeRow {
  /** Folders end in "/", so a clip named like a folder keeps its own id. */
  id: string;
  /** What a tag on this row is set on: the folder, or the clip's first file. */
  tagPath: string;
  name: string;
  depth: number;
  files: number;
  bytes: number;
  item?: PlanItem;
}

const newFolder = (path: string): FolderNode => ({
  path,
  folders: [],
  items: [],
  files: 0,
  bytes: 0,
});

export function buildTree(items: readonly PlanItem[]): FolderNode {
  const root = newFolder("");
  const known = new Map([["", root]]);
  const folder = (path: string): FolderNode => {
    const found = known.get(path);
    if (found) return found;
    const node = newFolder(path);
    known.set(path, node);
    folder(dirname(path)).folders.push(node);
    return node;
  };
  for (const item of items) {
    folder(dirname(item.key)).items.push(item);
    for (const path of ["", ...ancestors(item.key)]) {
      const node = folder(path);
      node.files += item.paths.length;
      node.bytes += item.bytes;
    }
  }
  return root;
}

const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);

const itemRow = (item: PlanItem, depth: number, name = nameOf(item.key)): TreeRow => ({
  id: item.key,
  tagPath: item.paths[0],
  name,
  depth,
  files: item.paths.length,
  bytes: item.bytes,
  item,
});

const byPath = (a: { path: string }, b: { path: string }) => a.path.localeCompare(b.path);

/** The rows on screen: the contents of every open folder, folders first. */
export function treeRows(node: FolderNode, open: ReadonlySet<string>, depth = 0): TreeRow[] {
  const folders = [...node.folders].sort(byPath).flatMap((f): TreeRow[] => {
    const { files, bytes, path } = f;
    const row = { id: `${path}/`, tagPath: path, name: nameOf(path), depth, files, bytes };
    return open.has(row.id) ? [row, ...treeRows(f, open, depth + 1)] : [row];
  });
  return [...folders, ...node.items.map((item) => itemRow(item, depth))];
}

/** Search results: files only, by their whole path. */
export const flatRows = (items: readonly PlanItem[]) =>
  items.map((item) => itemRow(item, 0, item.key));

/** The source paths these rows stand for; a folder's own rows inside it aren't needed twice. */
export function tagPaths(ids: ReadonlySet<string>, items: readonly PlanItem[]): string[] {
  const folders = [...ids].filter((id) => id.endsWith("/")).map((id) => id.slice(0, -1));
  const picked = items.filter((item) => ids.has(item.key)).map((item) => item.paths[0]);
  return [...folders, ...picked];
}

/** The keys of every item these rows cover. */
export function itemKeys(ids: ReadonlySet<string>, items: readonly PlanItem[]): string[] {
  return items
    .filter((i) => ids.has(i.key) || ancestors(i.key).some((folder) => ids.has(`${folder}/`)))
    .map((i) => i.key);
}

/** Skipped files per folder (by row id) and per item. */
export function skippedFiles(items: readonly PlanItem[], skipped: ReadonlySet<string>) {
  const counts = new Map<string, number>();
  for (const item of items) {
    if (!skipped.has(item.key)) continue;
    for (const id of [item.key, ...ancestors(item.key).map((f) => `${f}/`)]) {
      counts.set(id, (counts.get(id) ?? 0) + item.paths.length);
    }
  }
  return counts;
}
