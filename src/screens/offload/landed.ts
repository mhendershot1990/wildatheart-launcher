import type { CopyPlanLine } from "@/api/types";

/** The deepest folder all of these files are in. */
export function commonFolder(files: readonly string[]): string {
  const [first = [], ...rest] = files.map((file) => file.split("/").slice(0, -1));
  const same = first.findIndex((part, i) => rest.some((other) => other[i] !== part));
  return (same === -1 ? first : first.slice(0, same)).join("/");
}

/** Where a copy job put its files: one folder per destination, with its whole path. */
export function landedIn(lines: readonly CopyPlanLine[]): Array<{ root: string; folder: string }> {
  const byRoot = new Map<string, string[]>();
  for (const { targets } of lines) {
    for (const [root, path] of Object.entries(targets))
      byRoot.set(root, [...(byRoot.get(root) ?? []), `${root}/${path}`]);
  }
  return [...byRoot].map(([root, files]) => ({ root, folder: commonFolder(files) }));
}
