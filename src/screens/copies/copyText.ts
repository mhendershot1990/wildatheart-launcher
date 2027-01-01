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

const GAPS_SHOWN = 5;

/** `1-99,101` becomes "100 frames, 1 to 101, missing 100". */
export function framesText(frames: string): string {
  const spans = frames.split(",").map((span) => span.split("-").map(Number));
  const count = spans.reduce((sum, span) => sum + span.at(-1)! - span[0] + 1, 0);
  const text = `${count.toLocaleString("en-US")} frames, ${spans[0][0]} to ${spans.at(-1)!.at(-1)}`;
  const gaps = spans.slice(1).map((span, i) => [spans[i].at(-1)! + 1, span[0] - 1]);
  if (gaps.length === 0) return text;
  const missing = gaps.slice(0, GAPS_SHOWN).map(([a, b]) => (a < b ? `${a} to ${b}` : a));
  return `${text}, missing ${missing.join(", ")}${gaps.length > GAPS_SHOWN ? " and more" : ""}`;
}
