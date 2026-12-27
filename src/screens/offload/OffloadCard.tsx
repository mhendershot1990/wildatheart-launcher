import { ShieldCheck, XCircle } from "lucide-react";
import { isActiveJob, jobsFor, useCopydJobs } from "@/api/copyd";
import { useLookups, type Lookups } from "@/api/lookups";
import { useCancelOffload } from "@/api/mutations";
import { useOffloadIssues } from "@/api/queries";
import type { Offload, RollStatus } from "@/api/types";
import { Button } from "@/components/ui/Button";
import { Panel, PanelHeader } from "@/components/ui/Panel";
import { StatusPill } from "@/components/ui/StatusPill";
import { dayLabel, formatBytes, formatTime } from "@/lib/format";
import { CANCELLABLE_OFFLOAD } from "@/lib/status";
import { useProjectId } from "@/state/project";
import { CopyJobBlock } from "./CopyJobBlock";
import { IssueRow } from "./IssueRow";

const DONE = new Set(["completed", "completed_with_warnings"]);

/** Files no copy job took: a cancelled job's files don't count as copied. */
function onlyOnSource(o: Offload): number {
  const jobs = o.jobs.filter((job) => job.status !== "canceled");
  return o.expected_file_count - jobs.reduce((n, job) => n + job.planned_file_count, 0);
}

/**
 * Decided for the whole card: the server secures it once every copy job is done and every copied
 * file has enough verified copies. Files that were never copied are always named.
 */
function SafeBadge({ offload: o, card }: { offload: Offload; card: RollStatus | undefined }) {
  const secured = card === "secured" && DONE.has(o.status);
  const left = onlyOnSource(o);
  if (secured && left === 0)
    return (
      <span className="flex items-center gap-1 text-xs font-medium text-ok">
        <ShieldCheck size={14} /> Safe to format
      </span>
    );
  return (
    <span className="flex items-center gap-1 text-xs text-warn">
      <XCircle size={14} />
      {secured ? "Copied files are secured" : "Not safe to format"}
      {left > 0 && ` · ${left.toLocaleString("en-US")} files only on the source`}
    </span>
  );
}

function offloadMeta(o: Offload, lookups: Lookups): string {
  return [
    `Cam ${lookups.camera(o.camera_uuid)?.label ?? "—"}`,
    dayLabel(lookups.day(o.shoot_day_uuid)?.day_number),
    `${o.expected_file_count} files`,
    formatBytes(o.expected_bytes),
    formatTime(o.created_at),
  ].join(" · ");
}

interface ActionsProps {
  o: Offload;
  card: RollStatus | undefined;
  onRest: () => void;
}

function Actions({ o, card, onRest }: ActionsProps) {
  const cancel = useCancelOffload(useProjectId());
  const local = useCopydJobs().data;
  const active = o.jobs.flatMap((job) => jobsFor(local, job.uuid)).filter(isActiveJob);
  const canCancel = CANCELLABLE_OFFLOAD.has(o.status);
  return (
    <>
      <SafeBadge offload={o} card={card} />
      {o.waiting_file_count > 0 && o.status !== "registering" && o.status !== "canceled" && (
        <Button size="sm" onClick={onRest}>
          Copy the rest…
        </Button>
      )}
      {canCancel && (
        <Button
          size="sm"
          variant="ghost"
          disabled={cancel.isPending}
          onClick={() => cancel.mutate({ uuid: o.uuid, jobIds: active.map((j) => j.jobId) })}
        >
          Cancel offload
        </Button>
      )}
    </>
  );
}

export function OffloadCard({ offload: o, onRest }: { offload: Offload; onRest: () => void }) {
  const lookups = useLookups(useProjectId());
  const local = useCopydJobs().data;
  const issues = useOffloadIssues(o.uuid).data ?? [];
  const card = lookups.roll(o.roll_uuid)?.status;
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
        actions={<Actions o={o} card={card} onRest={onRest} />}
      />
      {o.jobs.map((job) => (
        <CopyJobBlock key={job.uuid} job={job} local={local} />
      ))}
      {o.waiting_file_count > 0 && (
        <p className="px-4 py-2.5 text-xs text-warn">
          {o.waiting_file_count.toLocaleString("en-US")} files still wait for a copy job.
        </p>
      )}
      {issues.map((i) => (
        <IssueRow key={i.uuid} issue={i} />
      ))}
    </Panel>
  );
}
