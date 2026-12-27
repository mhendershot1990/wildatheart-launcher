import fs from "node:fs/promises";
import path from "node:path";
import type {
  DestinationCheck,
  ExistingOn,
  ExistingTarget,
  MhlHistory,
  TargetCheck,
} from "../../shared/copyd";

// Before a copy starts: which planned targets already exist on each destination. wah-copyd
// replaces an existing target without comparing (copy-manager CopyPipeline: temp file, then
// remove + move), so the wizard has to ask first.
//
// Fast for 10k+ files: each target folder is listed once (a missing folder costs one call), and
// only names that are there get a stat, a few dozen at a time. Nothing is hashed.

/** Existing targets listed for the UI; the counts are always complete. */
export const MAX_LISTED = 50_000;
/** Same mtime within this: FAT cards store mtimes in 2-second steps. */
const MTIME_SLACK_MS = 2_000;
const CONCURRENCY = 32;

export interface PlannedFile {
  /** Card-relative path. */
  path: string;
  /** Destination root → the path under it. */
  targets: Record<string, string>;
}

/** What the scan saw: size and mtime per card path. */
export type SourceInfo = Map<string, { size: number; mtimeMs?: number }>;

/** One copy job: where it copies to, and its planned files. */
export interface CheckJob {
  destinations: Array<{ label: string; root: string }>;
  files: AsyncIterable<PlannedFile[]>;
}

export interface CheckInput {
  offloadUuid: string;
  jobs: CheckJob[];
  source: SourceInfo;
}

/** `target` without the part it shares with the end of `path`: where wah-copyd writes `ascmhl/`. */
function targetFolder(file: string, target: string): string {
  const from = file.split("/");
  const to = target.split("/");
  while (from.length > 0 && to.length > 0 && from.at(-1) === to.at(-1)) {
    from.pop();
    to.pop();
  }
  return to.join("/");
}

const fold = (name: string) => name.normalize("NFC").toLowerCase();

/** Lists each folder once; names folded, since NAS and APFS volumes are usually case-insensitive. */
function folderLister() {
  const cache = new Map<string, Promise<Set<string>>>();
  return (dir: string) => {
    let names = cache.get(dir);
    if (!names) {
      names = fs.readdir(dir).then(
        (list) => new Set(list.map(fold)),
        () => new Set<string>(),
      );
      cache.set(dir, names);
    }
    return names;
  };
}

type Seen = { size: number; mtimeMs?: number } | undefined;
/** null: not there. `unreadable` counts as different. */
type Found = { state: ExistingOn["state"]; size: number; unreadable?: true } | null;

/** Same size and mtime as the scan saw on the card (no mtime known: not identical). */
function sameAsSource(st: { size: number; mtimeMs: number }, seen: Seen): boolean {
  if (seen?.mtimeMs === undefined || st.size !== seen.size) return false;
  return Math.abs(st.mtimeMs - seen.mtimeMs) <= MTIME_SLACK_MS;
}

async function lookUp(
  list: ReturnType<typeof folderLister>,
  full: string,
  seen: Seen,
): Promise<Found> {
  if (!(await list(path.dirname(full))).has(fold(path.basename(full)))) return null;
  try {
    const st = await fs.stat(full);
    return { state: sameAsSource(st, seen) ? "identical" : "different", size: st.size };
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") return null;
    return { state: "different", size: 0, unreadable: true };
  }
}

/** Runs `fn` over `items`, CONCURRENCY at a time. */
async function inBatches<T>(items: T[], fn: (item: T) => Promise<void>): Promise<void> {
  for (let i = 0; i < items.length; i += CONCURRENCY) {
    await Promise.all(items.slice(i, i + CONCURRENCY).map(fn));
  }
}

const emptyCheck = (label: string, root: string): DestinationCheck => ({
  label,
  root,
  checked: 0,
  identical: 0,
  different: 0,
  history: [],
  unreadable: 0,
});

/** `<folder>/ascmhl/` per planned folder: a previous copy's history (normal for a re-offload). */
export async function mhlHistory(root: string, folders: Iterable<string>): Promise<MhlHistory[]> {
  const out: MhlHistory[] = [];
  for (const folder of [...new Set(folders)].sort()) {
    try {
      const names = await fs.readdir(path.join(root, folder, "ascmhl"));
      out.push({ folder, generations: names.filter((n) => n.endsWith(".mhl")).length });
    } catch {
      // no history there
    }
  }
  return out;
}

interface Tally {
  /** By label and folder: jobs copying to the same place share one. */
  places: Map<string, { check: DestinationCheck; folders: Set<string> }>;
  existing: ExistingTarget[];
  truncated: boolean;
  planned: number;
}

function placeFor(t: Tally, dest: { label: string; root: string }) {
  const key = `${dest.label}|${dest.root}`;
  const place = t.places.get(key) ?? {
    check: emptyCheck(dest.label, dest.root),
    folders: new Set<string>(),
  };
  t.places.set(key, place);
  return place;
}

async function checkPage(
  places: Array<ReturnType<typeof placeFor>>,
  look: (full: string, file: PlannedFile) => Promise<Found>,
  page: PlannedFile[],
  t: Tally,
) {
  t.planned += page.length;
  await inBatches(page, async (file) => {
    const on: ExistingOn[] = [];
    for (const { check, folders } of places) {
      const target = file.targets[check.root];
      if (target === undefined) continue;
      folders.add(targetFolder(file.path, target));
      check.checked += 1;
      const found = await look(path.join(check.root, target), file);
      if (found === null) continue;
      if (found.unreadable) check.unreadable += 1;
      if (found.state === "identical") check.identical += 1;
      else check.different += 1;
      on.push({ label: check.label, target, state: found.state, size: found.size });
    }
    if (on.length === 0) return;
    if (t.existing.length < MAX_LISTED) t.existing.push({ path: file.path, on });
    else t.truncated = true;
  });
}

/** Looks up every job's planned targets on its destinations. */
export async function checkTargets(input: CheckInput): Promise<TargetCheck> {
  const list = folderLister();
  const look = (full: string, file: PlannedFile) => lookUp(list, full, input.source.get(file.path));
  const t: Tally = { places: new Map(), existing: [], truncated: false, planned: 0 };
  for (const job of input.jobs) {
    const places = job.destinations.map((dest) => placeFor(t, dest));
    for await (const page of job.files) await checkPage(places, look, page, t);
  }
  for (const { check, folders } of t.places.values()) {
    check.history = await mhlHistory(check.root, folders);
  }
  t.existing.sort((a, b) => a.path.localeCompare(b.path));
  return {
    offloadUuid: input.offloadUuid,
    planned: t.planned,
    destinations: [...t.places.values()].map((place) => place.check),
    existing: t.existing,
    truncated: t.truncated,
  };
}

/** Every existing target on every destination. */
export const existingCount = (check: TargetCheck): number =>
  check.destinations.reduce((n, d) => n + d.identical + d.different, 0);
