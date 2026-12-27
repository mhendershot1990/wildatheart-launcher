import { useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Send, Sparkles } from "lucide-react";
import { useCancelResolveJob, useMoveResolveJob } from "@/api/mutations";
import { useSettings } from "@/api/queries";
import { useResolveJobs, useResolveQueue, useWorkstations } from "@/api/resolveQueries";
import type { ResolveJob } from "@/api/resolveTypes";
import { Button } from "@/components/ui/Button";
import { PageHeader, Panel, PanelHeader, Stat } from "@/components/ui/Panel";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { QueryState } from "@/components/ui/QueryState";
import { StatusPill } from "@/components/ui/StatusPill";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { dayLabel, formatTime } from "@/lib/format";
import { useSession } from "@/state/session";
import { useProjectId } from "@/state/project";
import {
  ACTIVE_JOB,
  itemProgress,
  queueMoves,
  stepText,
  targetText,
  type QueueMoves,
} from "./jobText";
import { NewJobModal } from "./NewJobModal";
import { RenderNodes } from "./RenderNodes";
import { useSendBlocked } from "./sendGate";
import { Waiting } from "./Waiting";

const HEADERS = [
  "Project",
  "Day",
  "Runs",
  "Status",
  "Step",
  "Items",
  "Target",
  "Worker",
  "Created",
  "",
];

interface RowContext {
  station: (uuid: string) => string;
  me: string;
  /** Producers and admins may cancel anyone's job; JobOut doesn't say who sent it. */
  canCancel: boolean;
}

function Items({ job }: { job: ResolveJob }) {
  const items = itemProgress(job);
  const tone = job.status === "completed_with_errors" || items.failed ? "bg-warn" : "bg-accent";
  return (
    <Td className="w-44">
      <ProgressBar value={items.value} tone={tone} />
      <div className="mt-1 text-[11px] text-faint">
        {items.done}/{items.total} done{items.failed ? ` · ${items.failed} failed` : ""}
      </div>
    </Td>
  );
}

function MoveButtons({ job, moves }: { job: ResolveJob; moves: QueueMoves }) {
  const move = useMoveResolveJob();
  const button = (label: string, icon: ReactNode, before: string | null | undefined) => (
    <Button
      size="sm"
      variant="ghost"
      aria-label={label}
      icon={icon}
      disabled={before === undefined || move.isPending}
      onClick={() => before !== undefined && move.mutate({ uuid: job.uuid, before })}
    />
  );
  return (
    <>
      {button("Run earlier", <ArrowUp size={12} />, moves.up)}
      {button("Run later", <ArrowDown size={12} />, moves.down)}
    </>
  );
}

interface JobRowProps {
  job: ResolveJob;
  ctx: RowContext;
  /** In the queue only. */
  moves?: QueueMoves;
}

function JobActions({ job, ctx, moves }: JobRowProps) {
  const cancel = useCancelResolveJob();
  return (
    <Td className="text-right whitespace-nowrap">
      {moves && job.status === "queued" && <MoveButtons job={job} moves={moves} />}
      {ctx.canCancel && ACTIVE_JOB.has(job.status) && (
        <Button size="sm" variant="ghost" onClick={() => cancel.mutate(job.uuid)}>
          Cancel
        </Button>
      )}
    </Td>
  );
}

function JobRow({ job, ctx, moves }: JobRowProps) {
  const worker = job.claimed_by_workstation_uuid;
  return (
    <Tr>
      <Td className="font-mono">{job.project_code}</Td>
      <Td className="font-mono">
        {dayLabel(job.day_number)}
        {job.day_date && <span className="ml-1.5 text-faint">{job.day_date}</span>}
      </Td>
      <Td>{job.workflow_label ?? "By hand"}</Td>
      <Td>
        <StatusPill status={job.status} />
        {job.error && <div className="mt-1 max-w-56 text-[11px] text-err">{job.error}</div>}
      </Td>
      <Td className="text-muted">{stepText(job)}</Td>
      <Items job={job} />
      <Td className="text-muted">{targetText(job, ctx.me, ctx.station)}</Td>
      <Td className="font-mono text-muted" title={job.resolve_version ?? undefined}>
        {worker ? ctx.station(worker) : "—"}
      </Td>
      <Td className="text-muted">{formatTime(job.created_at)}</Td>
      <JobActions job={job} ctx={ctx} moves={moves} />
    </Tr>
  );
}

function Summary({ jobs }: { jobs: ResolveJob[] }) {
  const count = (statuses: string[]) => jobs.filter((j) => statuses.includes(j.status)).length;
  return (
    <div className="grid grid-cols-4 gap-3">
      <Stat label="Running" value={count(["running", "claimed"])} tone="text-accent" />
      <Stat label="Queued" value={count(["queued"])} />
      <Stat label="Completed" value={count(["completed"])} tone="text-ok" />
      <Stat
        label="With errors"
        value={count(["completed_with_errors", "failed"])}
        tone="text-err"
      />
    </div>
  );
}

function useRowContext(): RowContext {
  const role = useSession().info?.user.role;
  const stations = useWorkstations(role === "admin").data ?? [];
  return {
    station: (uuid) => stations.find((w) => w.uuid === uuid)?.display_name ?? uuid.slice(0, 8),
    me: useSettings().data?.workstationId ?? "",
    canCancel: role === "admin" || role === "producer",
  };
}

function JobPanel(props: {
  title: string;
  meta: string;
  query: ReturnType<typeof useResolveJobs>;
  ctx: RowContext;
  queue?: boolean;
}) {
  const shown = (rows: ResolveJob[]) =>
    props.queue ? rows : rows.filter((j) => !ACTIVE_JOB.has(j.status));
  return (
    <Panel>
      <PanelHeader title={props.title} meta={props.meta} />
      <QueryState
        query={props.query}
        isEmpty={(rows) => shown(rows).length === 0}
        empty={{
          icon: <Sparkles size={24} />,
          title: props.queue ? "Nothing in the queue" : "No finished Resolve jobs yet",
        }}
      >
        {(rows) => (
          <Table>
            <thead>
              <tr>
                {HEADERS.map((h) => (
                  <Th key={h}>{h}</Th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown(rows).map((j) => (
                <JobRow
                  key={j.uuid}
                  job={j}
                  ctx={props.ctx}
                  moves={props.queue ? queueMoves(rows, j.uuid) : undefined}
                />
              ))}
            </tbody>
          </Table>
        )}
      </QueryState>
    </Panel>
  );
}

export function Jobs() {
  const jobs = useResolveJobs(useProjectId());
  const queue = useResolveQueue();
  const blocked = useSendBlocked();
  const ctx = useRowContext();
  const [creating, setCreating] = useState(false);
  return (
    <div className="flex-1 overflow-auto">
      <PageHeader
        title="Transcode jobs"
        subtitle="Resolve jobs (import, sync, timelines, renders) run by DaVinci Resolve Studio. One job per shoot day."
        actions={
          <Button
            variant="primary"
            icon={<Send size={14} />}
            onClick={() => setCreating(true)}
            disabled={blocked !== null}
            title={blocked ?? undefined}
          >
            Send to Resolve
          </Button>
        }
      />
      <div className="flex flex-col gap-4 px-6 pb-6">
        {blocked && <p className="text-xs text-warn">{blocked}</p>}
        <Summary jobs={jobs.data ?? []} />
        <RenderNodes />
        <JobPanel
          title="Queue"
          meta="Next one first, every project"
          query={queue}
          ctx={ctx}
          queue
        />
        <Waiting />
        <JobPanel title="Finished" meta="Newest first" query={jobs} ctx={ctx} />
      </div>
      {creating && <NewJobModal onClose={() => setCreating(false)} />}
    </div>
  );
}
