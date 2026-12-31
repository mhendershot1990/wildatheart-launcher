import type { JobDetail } from "../../../shared/copyd";

const backups = (n: number) => `${n} verified ${n === 1 ? "backup" : "backups"}`;

/** Where a copy is at, in a few words. */
export function copyText(job: JobDetail): string {
  const texts: Record<JobDetail["state"], string> = {
    scheduled: "Waiting",
    running: `Copying, ${job.filesDone} of ${job.filesTotal}`,
    paused: "Paused",
    suspended: "Stopped until the drive is back",
    cancelled: "Cancelled",
    failed: "Not everything was copied",
    completed: backups(job.destinations.length),
  };
  return texts[job.state];
}

export function copyTone(job: JobDetail): string {
  if (job.state === "completed") return "text-ok";
  if (job.state === "failed") return "text-err";
  return job.state === "running" ? "text-info" : "text-muted";
}

export const lastFolder = (path: string) => path.split("/").filter(Boolean).at(-1) ?? "";
