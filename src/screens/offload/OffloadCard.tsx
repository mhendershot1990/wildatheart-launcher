import { CheckCircle2, RotateCcw, ShieldCheck, XCircle } from "lucide-react";
import { copyJobFor, isActiveJob, jobsFor, useCopydJobs } from "@/api/copyd";
import { useLookups, type Lookups } from "@/api/lookups";
import { useCancelOffload, useRetryOffload } from "@/api/mutations";
import { useOffloadIssues } from "@/api/queries";
import type { Offload, OffloadDestination } from "@/api/types";
import { Button } from "@/components/ui/Button";
import { Panel, PanelHeader } from "@/components/ui/Panel";
import { StatusPill } from "@/components/ui/StatusPill";
import { dayLabel, formatBytes, formatTime } from "@/lib/format";
import { CANCELLABLE_OFFLOAD, RETRYABLE_OFFLOAD, SETTLED_OFFLOAD } from "@/lib/status";
import { useProjectId } from "@/state/project";
import type { JobDetail } from "../../../shared/copyd";
import { IssueRow } from "./IssueRow";
import { JobProgress } from "./JobProgress";

function SafeBadge({ status }: { status: string }) {
  if (status === "completed")
    return (
      <span className="flex items-center gap-1 text-xs font-medium text-ok">
        <ShieldCheck size={14} /> Safe to format
      </span>
    );
  if (status === "completed_with_warnings")
    return (
      <span className="flex items-center gap-1 text-xs text-warn">
        <CheckCircle2 size={14} /> Secured with warnings
      </span>
    );
  return (
    <span className="flex items-center gap-1 text-xs text-muted">
      <XCircle size={14} /> Not safe to format
    </span>
  );
}

/** The newest attempt per destination label. */
export function latestAttempts(destinations: OffloadDestination[]): OffloadDestination[] {
  const latest = new Map<string, OffloadDestination>();
  for (const d of destinations) {
    const seen = latest.get(d.label);
    if (!seen || d.attempt > seen.attempt) latest.set(d.label, d);
  }
  return [...latest.values()];
}

interface RetryTarget {
  uuid: string;
  jobId: string;
}

function Destinations({ o, retry }: { o: Offload; retry: ((label?: string) => void) | null }) {
  return (
    <div className="flex flex-col gap-2 px-4 py-3">
      {latestAttempts(o.destinations).map((d) => (
        <div
          key={d.label}
          className="grid grid-cols-[120px_1fr_auto_auto] items-center gap-3 text-xs"
        >
          <span className="font-medium">
            {d.label}
            {d.attempt > 1 && <span className="ml-1 text-faint">#{d.attempt}</span>}
          </span>
          <span className="truncate font-mono text-[10.5px] text-faint">
            {d.absolute_destination_path}
          </span>
          <StatusPill status={d.state ?? (SETTLED_OFFLOAD.has(o.status) ? o.status : "copying")} />
          {d.state === "failed" && retry ? (
            <Button
              size="sm"
              variant="ghost"
              icon={<RotateCcw size={12} />}
              onClick={() => retry(d.label)}
            >
              Retry
            </Button>
          ) : (
            <span />
          )}
        </div>
      ))}
    </div>
  );
}

function offloadMeta(o: Offload, lookups: Lookups): string {
  const roll = lookups.roll(o.roll_uuid);
  const camera = roll ? lookups.camera(roll.camera_uuid) : undefined;
  const day = roll ? lookups.day(roll.shoot_day_uuid) : undefined;
  return [
    `Cam ${camera?.label ?? "—"}`,
    dayLabel(day?.day_number),
    `${o.expected_file_count} files`,
    formatBytes(o.expected_bytes),
    o.started_at ? formatTime(o.started_at) : "not started",
  ].join(" · ");
}

/**
 * What to retry, or null. Only a job in *this* workstation's helper can be retried here: an
 * offload copied on another workstation is retried there.
 */
export function retryTarget(o: Offload, localJobs: JobDetail[]): RetryTarget | null {
  if (!RETRYABLE_OFFLOAD.has(o.status)) return null;
  const mine = localJobs.filter((j) => j.externalRef === o.uuid && j.mode === "offload");
  const job = mine.find((j) => j.jobId === o.copy_job_id) ?? mine[0];
  return job ? { uuid: o.uuid, jobId: job.jobId } : null;
}

function Actions({ o, jobs }: { o: Offload; jobs: JobDetail[] }) {
  const projectId = useProjectId();
  const cancel = useCancelOffload(projectId);
  const retry = useRetryOffload(projectId);
  const target = retryTarget(o, jobs);
  const active = jobs.filter(isActiveJob).map((j) => j.jobId);
  return (
    <>
      <SafeBadge status={o.status} />
      {target && (
        <Button
          size="sm"
          icon={<RotateCcw size={12} />}
          disabled={retry.isPending}
          onClick={() => retry.mutate(target)}
        >
          Retry
        </Button>
      )}
      {CANCELLABLE_OFFLOAD.has(o.status) && (
        <Button
          size="sm"
          variant="ghost"
          disabled={cancel.isPending}
          onClick={() => cancel.mutate({ uuid: o.uuid, jobIds: active })}
        >
          Cancel
        </Button>
      )}
    </>
  );
}

export function OffloadCard({ offload: o }: { offload: Offload }) {
  const projectId = useProjectId();
  const lookups = useLookups(projectId);
  const allJobs = useCopydJobs().data;
  const jobs = jobsFor(allJobs, o.uuid);
  const copy = copyJobFor(allJobs, o.uuid);
  const issues = useOffloadIssues(o.uuid).data ?? [];
  const retry = useRetryOffload(projectId);
  const target = retryTarget(o, jobs);
  const retryLabel = target ? (label?: string) => retry.mutate({ ...target, label }) : null;
  return (
    <Panel>
      <PanelHeader
        title={
          <span className="flex items-center gap-2">
            <span className="font-mono">{o.roll_name}</span>
            <StatusPill status={o.status} />
          </span>
        }
        meta={offloadMeta(o, lookups)}
        actions={<Actions o={o} jobs={jobs} />}
      />
      {copy && (
        <div className="border-b border-line px-4 py-3">
          <JobProgress job={copy} />
        </div>
      )}
      <Destinations o={o} retry={retryLabel} />
      {issues.map((i) => (
        <IssueRow key={i.uuid} issue={i} />
      ))}
    </Panel>
  );
}
