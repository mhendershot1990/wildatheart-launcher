import fs from "node:fs";
import type { CopiedFile, CopyRequest, CopyResult } from "../../shared/copies";
import type { CopydClient } from "../copyd/flowContext";
import { readNdjson } from "../copyd/ndjson";
import type { JobDetail, JsonObject, ScanResult } from "../copyd/types";
import { checkFolders, checkSpace } from "./checks";

// Copies a folder to other folders and keeps the list. No server and no login (dev-docs/19).

/** The most the copy tool lists. */
const LISTED = 500;
const FILES_SHOWN = 500;
const DONE = new Set(["completed", "failed", "cancelled"]);

/** Today's offloads carry the server's id; they have their own screen. */
const isMine = (job: JobDetail) => job.mode === "offload" && !job.externalRef;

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

export async function readResult(job: JobDetail, log: string): Promise<CopyResult> {
  const ids = job.destinations.map((d) => d.id);
  const verified = new Map(ids.map((id) => [id, 0]));
  const good: CopiedFile[] = [];
  const bad: CopiedFile[] = [];
  let fileCount = 0;
  for await (const line of fileLines(log)) {
    fileCount += 1;
    for (const id of ids) {
      if (line.destinations?.[id]?.state === "verified") verified.set(id, verified.get(id)! + 1);
    }
    const problem = problemOf(line, ids);
    const list = problem ? bad : good;
    if (list.length < FILES_SHOWN) list.push({ path: line.path, size: line.size, problem });
  }
  const backups = job.destinations.map((d) => ({
    path: d.rootPath,
    files: fileCount,
    verified: verified.get(d.id)!,
  }));
  return { backups, files: [...bad, ...good].slice(0, FILES_SHOWN), fileCount };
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

  async function start(ask: CopyRequest): Promise<JobDetail> {
    const { source, targets } = checkFolders(ask);
    await checkWaiting(targets);
    const client = await copyd();
    const scan = await client.request<ScanResult>("scan", { source });
    fs.rmSync(scan.manifestPath, { force: true });
    if (scan.fileCount === 0) throw new Error("There are no files in that folder.");
    checkSpace(targets, scan.totalBytes);
    const params = { source, destinations: targets, label: ask.name.trim() };
    return client.request<JobDetail>("startJob", { ...params, verifyMode: "standard" });
  }

  return {
    start,
    list,
    async result(jobId: string): Promise<CopyResult> {
      const job = await mine(jobId);
      const client = await copyd();
      const log = await client.request<{ transferLogPath: string }>("transferLog", { jobId });
      return readResult(job, log.transferLogPath);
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
