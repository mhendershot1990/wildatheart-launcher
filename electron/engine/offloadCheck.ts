import fs from "node:fs";
import type { TargetCheck } from "../../shared/copyd";
import { readNdjson } from "../copyd/ndjson";
import { currentDestinations } from "../copyd/offload";
import type { CommitOut, PlanLineOut } from "../copyd/types";
import { checkTargets, type PlannedFile, type SourceInfo } from "./targetCheck";

// The target check for a registered offload, from main-held state only: the commit (destination
// roots from the server), its plan pages and the scan's manifest (sizes and mtimes).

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

/** Plan lines → the files wah-copyd will write (copy lines with a folder). */
export function plannedFiles(lines: PlanLineOut[]): PlannedFile[] {
  const out: PlannedFile[] = [];
  for (const line of lines) {
    if (line.action !== "copy" || line.target_folder === null) continue;
    const folder = line.target_folder;
    out.push({ path: line.path, folder, target: folder ? `${folder}/${line.path}` : line.path });
  }
  return out;
}

async function* plannedPages(pages: AsyncIterable<PlanLineOut[]>): AsyncGenerator<PlannedFile[]> {
  for await (const page of pages) yield plannedFiles(page);
}

export interface OffloadCheckInput {
  commit: CommitOut;
  pages: AsyncIterable<PlanLineOut[]>;
  manifestPath?: string;
}

export async function checkOffload(input: OffloadCheckInput): Promise<TargetCheck> {
  return checkTargets({
    offloadUuid: input.commit.offload.uuid,
    destinations: currentDestinations(input.commit.offload),
    files: plannedPages(input.pages),
    source: await sourceInfo(input.manifestPath),
  });
}
