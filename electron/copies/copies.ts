import fs from "node:fs";
import type { CopiedFile, CopyRequest, CopyResult } from "../../shared/copies";
import type { CopydClient } from "../copyd/flowContext";
import { readNdjson } from "../copyd/ndjson";
import type { JobDetail, JsonObject, ScanResult } from "../copyd/types";
import { checkFolders, checkSpace } from "./checks";
import { type ClipLine, frameRanges, readClips, sequenceOf } from "./clipList";

// Copies folders to other folders and keeps the list. Needs no server or login (dev-docs/19).

/** The most the copy tool lists. */
const LISTED = 500;
const FILES_SHOWN = 500;
const DONE = new Set(["completed", "failed", "cancelled"]);

/** Today's offloads carry the server's id; they have their own screen. */
const isMine = (job: JobDetail) => job.mode === "offload" && !job.externalRef;

/** One folder and the new folders it becomes. */
export interface CopyPlan {
  source: string;
  targets: string[];
  label: string;
  metadata?: JsonObject;
}

type FileLine = JsonObject & {
  path: string;
  size: number;
  error?: string;
  destinations?: Record<string, { state: string }>;
};

function problemOf(line: FileLine, ids: string[]): string | undefined {
  const missing = ids.some((id) => line.destinations?.[id]?.state !== "verified");
  return missing ? (line.error ?? "Not copied") : undefined;
}

async function* fileLines(log: string): AsyncGenerator<FileLine> {
  for await (const line of readNdjson(log)) {
    if (typeof line.path === "string") yield line as FileLine;
  }
}

/** The files as they are shown: each image sequence is one. */
function fileRows(clips: ClipLine[]) {
  const sequences = clips
    .flatMap((clip) => sequenceOf(clip) ?? [])
    .map((sequence) => ({ ...sequence, size: 0, bad: [] as string[], problem: "" }));
  const byFrame = new Map(sequences.flatMap((s) => s.frames.map((frame) => [frame, s] as const)));
  const singles: CopiedFile[] = [];
  return {
    add({ path, size }: FileLine, problem?: string): void {
      const sequence = byFrame.get(path);
      if (!sequence) {
        singles.push({ path, size, problem });
        return;
      }
      sequence.size += size;
      if (problem) {
        sequence.bad.push(path);
        sequence.problem ||= problem;
      }
    },
    all: (): CopiedFile[] => [
      ...sequences.map(({ path, size, frames, bad, problem }) => ({
        path,
        size,
        frames: frameRanges(frames),
        problem: problem && `Frames ${frameRanges(bad.sort())}: ${problem}`,
      })),
      ...singles,
    ],
  };
}

export async function readResult(
  job: JobDetail,
  log: string,
  clips: ClipLine[],
): Promise<CopyResult> {
  const ids = job.destinations.map((d) => d.id);
  const verified = new Map(ids.map((id) => [id, 0]));
  const rows = fileRows(clips);
  let fileCount = 0;
  for await (const line of fileLines(log)) {
    fileCount += 1;
    for (const id of ids) {
      if (line.destinations?.[id]?.state === "verified") verified.set(id, verified.get(id)! + 1);
    }
    rows.add(line, problemOf(line, ids));
  }
  const backups = job.destinations.map((d) => ({
    path: d.rootPath,
    files: fileCount,
    verified: verified.get(d.id)!,
  }));
  const files = rows.all().sort((a, b) => Number(!!b.problem) - Number(!!a.problem));
  const hidden = Math.max(0, files.length - FILES_SHOWN);
  return { backups, files: files.slice(0, FILES_SHOWN), hidden };
}

export function createCopies(copyd: () => Promise<CopydClient>) {
  async function list(): Promise<JobDetail[]> {
    const client = await copyd();
    const { jobs } = await client.request<{ jobs: JobDetail[] }>("jobs", { limit: LISTED });
    // The list has no destinations; each job does.
    return Promise.all(
      jobs.filter(isMine).map((j) => client.request<JobDetail>("job", { jobId: j.jobId })),
    );
  }

  async function mine(jobId: string): Promise<JobDetail> {
    const job = await (await copyd()).request<JobDetail>("job", { jobId });
    if (!isMine(job)) throw new Error("That copy belongs to today's Offloads screen.");
    return job;
  }

  /** Two copies waiting for the same folder would mix. */
  async function checkWaiting(targets: string[]): Promise<void> {
    const busy = (await list()).filter((job) => !DONE.has(job.state));
    const taken = busy.flatMap((job) => job.destinations.map((d) => d.rootPath.toLowerCase()));
    const target = targets.find((t) => taken.includes(t.toLowerCase()));
    if (target) throw new Error(`Another copy is already going to ${target}.`);
  }

  async function countBytes(source: string): Promise<number> {
    const scan = await (await copyd()).request<ScanResult>("scan", { source });
    fs.rmSync(scan.manifestPath, { force: true });
    if (scan.fileCount === 0) throw new Error(`There are no files in ${source}.`);
    return scan.totalBytes;
  }

  /** Checks every plan before the first one starts. */
  async function startAll(
    plans: CopyPlan[],
    onStarted?: (jobId: string) => void,
  ): Promise<JobDetail[]> {
    const targets = plans.flatMap((plan) => plan.targets);
    const twice = targets.find((t, i) => targets.indexOf(t) < i);
    if (twice) throw new Error(`Two folders would go to ${twice}.`);
    await checkWaiting(targets);
    const copies: { target: string; bytes: number }[] = [];
    for (const plan of plans) {
      const bytes = await countBytes(plan.source);
      copies.push(...plan.targets.map((target) => ({ target, bytes })));
    }
    checkSpace(copies);
    const client = await copyd();
    const jobs: JobDetail[] = [];
    for (const { targets: destinations, ...plan } of plans) {
      const params = { ...plan, destinations, verifyMode: "standard" };
      const job = await client.request<JobDetail>("startJob", params);
      // Not after the last one: this copy can be done before the next has started.
      onStarted?.(job.jobId);
      jobs.push(job);
    }
    return jobs;
  }

  async function start(ask: CopyRequest): Promise<JobDetail> {
    const [job] = await startAll([{ ...checkFolders(ask), label: ask.name.trim() }]);
    return job;
  }

  return {
    start,
    startAll,
    list,
    async result(jobId: string): Promise<CopyResult> {
      const job = await mine(jobId);
      const client = await copyd();
      const log = await client.request<{ transferLogPath: string }>("transferLog", { jobId });
      const clips = await readClips(client, log.transferLogPath);
      return readResult(job, log.transferLogPath, clips);
    },
    async cancel(jobId: string): Promise<void> {
      await mine(jobId);
      await (await copyd()).request("cancel", { jobId });
    },
    async retry(jobId: string): Promise<void> {
      await mine(jobId);
      await (await copyd()).request("retry", { jobId });
    },
  };
}
