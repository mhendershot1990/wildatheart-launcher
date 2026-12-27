import type { ResolveJob } from "@/api/resolveTypes";

// Display helpers for a Resolve job row.

/** Statuses the server still lets a job be canceled from. */
export const ACTIVE_JOB: ReadonlySet<string> = new Set(["queued", "claimed", "running"]);

export function itemProgress(job: ResolveJob) {
  const c = job.item_counts;
  const total = Object.values(c).reduce((sum, n) => sum + (n ?? 0), 0);
  const done = (c.completed ?? 0) + (c.skipped ?? 0) + (c.failed ?? 0);
  return { total, done, failed: c.failed ?? 0, value: total ? done / total : 0 };
}

export function stepText(job: ResolveJob): string {
  if (job.current_step === null) return "—";
  const step = job.steps[job.current_step];
  if (!step) return "—";
  return `${step.type.replaceAll("_", " ")} (${job.current_step + 1}/${job.steps.length})`;
}

export function targetText(job: ResolveJob, me: string, name: (uuid: string) => string) {
  if (job.target === "any_render_node") return "Any render node";
  if (job.target === "session") return "Resolve plugin";
  const station = job.target_workstation_uuid ?? "";
  return station === me ? "This workstation" : name(station);
}

/** What to move a queued job in front of (null: the end); left out: it can't move that way. */
export interface QueueMoves {
  up?: string;
  down?: string | null;
}

/** Only queued jobs change places: running ones stay in front. */
export function queueMoves(queue: ResolveJob[], uuid: string): QueueMoves {
  const waiting = queue.filter((j) => j.status === "queued").map((j) => j.uuid);
  const at = waiting.indexOf(uuid);
  return {
    up: waiting[at - 1],
    down: at < waiting.length - 1 ? (waiting[at + 2] ?? null) : undefined,
  };
}
