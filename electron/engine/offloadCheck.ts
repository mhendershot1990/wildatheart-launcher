import fs from "node:fs";
import type { TargetCheck } from "../../shared/copyd";
import { readNdjson } from "../copyd/ndjson";
import { currentDestinations } from "../copyd/startJobs";
import type { CommitOut, CopyJob, PlanLineOut } from "../copyd/types";
import { checkTargets, type PlannedFile, type SourceInfo } from "./targetCheck";

// The target check for a registered offload, from main-held state only: the commit (destination
// roots from the server), its jobs' plan pages and the scan's manifest (sizes and mtimes).

/**
 * Size and mtime per card path, from the scan's manifest. Empty without one (gone, or an offload
 * registered before a restart): every existing target then counts as different.
 */
export async function sourceInfo(manifestPath: string | undefined): Promise<SourceInfo> {
  const info: SourceInfo = new Map();
  if (!manifestPath || !fs.existsSync(manifestPath)) return info;
  for await (const line of readNdjson(manifestPath)) {
    if (typeof line.path !== "string") continue;
    const mtime = typeof line.mtime === "string" ? Date.parse(line.mtime) : NaN;
    info.set(line.path, {
      size: Number(line.size ?? 0),
      mtimeMs: Number.isNaN(mtime) ? undefined : mtime,
    });
  }
  return info;
}

/** `target` without the part it shares with the end of `path`: where wah-copyd writes `ascmhl/`. */
export function targetFolder(path: string, target: string): string {
  const from = path.split("/");
  const to = target.split("/");
  while (from.length > 0 && to.length > 0 && from.at(-1) === to.at(-1)) {
    from.pop();
    to.pop();
  }
  return to.join("/");
}

/** Plan lines → the files wah-copyd will write. */
export function plannedFiles(lines: PlanLineOut[]): PlannedFile[] {
  return lines.flatMap(({ action, path, target }) =>
    action === "copy" && target !== null
      ? [{ path, target, folder: targetFolder(path, target) }]
      : [],
  );
}

async function* plannedPages(pages: AsyncIterable<PlanLineOut[]>): AsyncGenerator<PlannedFile[]> {
  for await (const page of pages) yield plannedFiles(page);
}

export interface OffloadCheckInput {
  commit: CommitOut;
  /** A job's committed plan, page by page. */
  pages: (job: CopyJob) => AsyncIterable<PlanLineOut[]>;
  manifestPath?: string;
}

export async function checkOffload(input: OffloadCheckInput): Promise<TargetCheck> {
  return checkTargets({
    offloadUuid: input.commit.offload.uuid,
    jobs: input.commit.offload.jobs.map((job) => ({
      destinations: currentDestinations(job),
      files: plannedPages(input.pages(job)),
    })),
    source: await sourceInfo(input.manifestPath),
  });
}
