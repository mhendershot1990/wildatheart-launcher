import { RotateCcw } from "lucide-react";
import { copyJobFor, isActiveJob, jobsFor } from "@/api/copyd";
import { useCancelCopyJob, useRetryCopyJob } from "@/api/mutations";
import { useJobPlan } from "@/api/queries";
import type { CopyJob, OffloadDestination } from "@/api/types";
import { Button } from "@/components/ui/Button";
import { StatusPill } from "@/components/ui/StatusPill";
import { formatBytes } from "@/lib/format";
import { CANCELLABLE_OFFLOAD, RETRYABLE_OFFLOAD, SETTLED_OFFLOAD } from "@/lib/status";
import { useProjectId } from "@/state/project";
import type { JobDetail } from "../../../shared/copyd";
import { JobProgress } from "./JobProgress";
import { landedIn } from "./landed";
import { ResolvePart } from "./ResolvePart";
import { ShowInFinder } from "./ShowInFinder";

// One copy job of an offload: its progress here, its destinations, retry and cancel.

/** The newest attempt per destination label. */
function latestAttempts(destinations: OffloadDestination[]): OffloadDestination[] {
  const latest = new Map<string, OffloadDestination>();
  for (const d of destinations) {
    const seen = latest.get(d.label);
    if (!seen || d.attempt > seen.attempt) latest.set(d.label, d);
  }
  return [...latest.values()];
}

/**
 * The wah-copyd job to retry, or null. Only a job in *this* workstation's helper can be retried
 * here: one copied on another workstation is retried there.
 */
export function retryJobId(job: CopyJob, localJobs: JobDetail[] | undefined): string | null {
  if (!RETRYABLE_OFFLOAD.has(job.status)) return null;
  const mine = jobsFor(localJobs, job.uuid).filter((j) => j.mode === "offload");
  return (mine.find((j) => j.jobId === job.copyd_job_id) ?? mine[0])?.jobId ?? null;
}

type Retry = ((label?: string) => void) | null;

function RetryButton({ onClick, disabled }: { onClick: () => void; disabled?: boolean }) {
  return (
    <Button
      size="sm"
      variant="ghost"
      icon={<RotateCcw size={12} />}
      disabled={disabled}
      onClick={onClick}
    >
      Retry
    </Button>
  );
}

function Destinations({ job, retry }: { job: CopyJob; retry: Retry }) {
  const fallback = SETTLED_OFFLOAD.has(job.status) ? job.status : "copying";
  const landed = landedIn(useJobPlan(job.uuid).data?.lines ?? []);
  const folderOf = (root: string) => landed.find((l) => l.root === root)?.folder;
  const rows = latestAttempts(job.destinations).map((d) => ({
    ...d,
    state: d.state ?? fallback,
    folder: folderOf(d.absolute_destination_path) ?? d.absolute_destination_path,
  }));
  return rows.map((d) => (
    <div
      key={d.label}
      className="grid grid-cols-[120px_1fr_auto_auto_auto] items-center gap-3 text-xs"
    >
      <span className="font-medium">
        {d.label}
        {d.attempt > 1 && <span className="ml-1 text-faint">#{d.attempt}</span>}
      </span>
      <span className="font-mono text-[10.5px] break-all text-faint">{d.folder}</span>
      {d.state === "completed" ? <ShowInFinder folder={d.folder} /> : <span />}
      <StatusPill status={d.state} />
      {d.state === "failed" && retry ? <RetryButton onClick={() => retry(d.label)} /> : <span />}
    </div>
  ));
}

export function CopyJobBlock({ job, local }: { job: CopyJob; local: JobDetail[] | undefined }) {
  const projectId = useProjectId();
  const cancel = useCancelCopyJob(projectId);
  const retry = useRetryCopyJob(projectId);
  const copy = copyJobFor(local, job.uuid);
  const jobId = retryJobId(job, local);
  const active = jobsFor(local, job.uuid).filter(isActiveJob);
  const again: Retry = jobId ? (label) => retry.mutate({ uuid: job.uuid, jobId, label }) : null;
  return (
    <section aria-label={job.label} className="flex flex-col gap-2 border-b border-line px-4 py-3">
      <div className="flex items-center gap-2 text-xs">
        <span className="font-medium">{job.label}</span>
        <StatusPill status={job.status} />
        <span className="text-faint">
          {job.planned_file_count} files · {formatBytes(job.planned_bytes)}
          {job.verify_mode === "none" && " · not verified"}
        </span>
        <span className="ml-auto flex gap-1">
          {again && <RetryButton disabled={retry.isPending} onClick={() => again()} />}
          {CANCELLABLE_OFFLOAD.has(job.status) && (
            <Button
              size="sm"
              variant="ghost"
              disabled={cancel.isPending}
              onClick={() => cancel.mutate({ uuid: job.uuid, jobIds: active.map((j) => j.jobId) })}
            >
              Cancel copy
            </Button>
          )}
        </span>
      </div>
      {copy && <JobProgress job={copy} />}
      <Destinations job={job} retry={again} />
      <ResolvePart job={job} />
    </section>
  );
}
