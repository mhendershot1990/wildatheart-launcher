import { useState } from "react";
import { Cpu, Plus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { PageHeader, Panel, PanelHeader, Stat } from "@/components/ui/Panel";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { Dot, StatusPill } from "@/components/ui/StatusPill";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { useNotWired } from "@/components/ui/Toast";
import { formatTime } from "@/lib/format";
import { proxyJobs, renderNodes } from "@/mock/offload";
import type { ProxyJob } from "@/types/api";
import { NewJobModal } from "./NewJobModal";

const ACTIVE = ["queued", "claimed", "rendering"];

function RenderNodes() {
  return (
    <Panel>
      <PanelHeader title="Render nodes" meta="Workstations running the headless Resolve worker" />
      <div className="grid grid-cols-3 gap-3 p-4">
        {renderNodes.map((n) => (
          <div
            key={n.name}
            className="flex items-center gap-3 rounded-md border border-line px-3 py-2.5"
          >
            <Cpu size={16} className="text-muted" />
            <div className="min-w-0 flex-1">
              <div className="font-mono text-xs font-medium">{n.name}</div>
              <div className="text-[11px] text-faint">{n.resolve}</div>
            </div>
            <span className="flex items-center gap-1.5 text-[11px] text-muted">
              <Dot tone={n.status === "busy" ? "accent" : "ok"} pulse={n.status === "busy"} />
              {n.status === "busy" ? `Job ${n.job}` : "Idle"}
            </span>
          </div>
        ))}
      </div>
    </Panel>
  );
}

function JobRow({ job }: { job: ProxyJob }) {
  const notWired = useNotWired();
  const { items } = job;
  return (
    <Tr>
      <Td className="font-mono text-muted">{job.uuid}</Td>
      <Td>{job.preset}</Td>
      <Td>
        <StatusPill status={job.status} />
      </Td>
      <Td className="tabular-nums">{job.priority}</Td>
      <Td className="w-56">
        <ProgressBar
          value={job.progress}
          tone={
            job.status === "completed_with_errors"
              ? "bg-warn"
              : job.progress === 1
                ? "bg-ok"
                : "bg-accent"
          }
        />
        <div className="mt-1 text-[11px] text-faint">
          {items.completed}/{items.total} done{items.failed ? ` · ${items.failed} failed` : ""}
          {items.skipped ? ` · ${items.skipped} skipped` : ""}
        </div>
      </Td>
      <Td className="font-mono text-muted">{job.claimed_by ?? "—"}</Td>
      <Td className="text-muted">{job.requested_by}</Td>
      <Td className="text-muted">{formatTime(job.created_at)}</Td>
      <Td className="text-right">
        {ACTIVE.includes(job.status) ? (
          <Button size="sm" variant="ghost" onClick={notWired("Cancel job")}>
            Cancel
          </Button>
        ) : job.items.failed > 0 ? (
          <Button size="sm" variant="ghost" onClick={notWired("Re-queue failed items")}>
            Retry failed
          </Button>
        ) : null}
      </Td>
    </Tr>
  );
}

export function Jobs() {
  const [creating, setCreating] = useState(false);
  const count = (statuses: string[]) => proxyJobs.filter((j) => statuses.includes(j.status)).length;
  return (
    <div className="flex-1 overflow-auto">
      <PageHeader
        title="Transcode jobs"
        subtitle="Proxy renders queued on the server and claimed by headless Resolve Studio workers."
        actions={
          <Button variant="primary" icon={<Plus size={14} />} onClick={() => setCreating(true)}>
            New job
          </Button>
        }
      />
      <div className="flex flex-col gap-4 px-6 pb-6">
        <div className="grid grid-cols-4 gap-3">
          <Stat label="Rendering" value={count(["rendering", "claimed"])} tone="text-accent" />
          <Stat label="Queued" value={count(["queued"])} />
          <Stat
            label="Completed (24h)"
            value={count(["completed", "completed_with_errors"])}
            tone="text-ok"
          />
          <Stat
            label="With errors"
            value={count(["completed_with_errors", "failed"])}
            tone="text-err"
          />
        </div>
        <RenderNodes />
        <Panel>
          <PanelHeader title="Queue" meta="Highest priority first" />
          <Table>
            <thead>
              <tr>
                <Th>Job</Th>
                <Th>Preset</Th>
                <Th>Status</Th>
                <Th>Prio</Th>
                <Th>Progress</Th>
                <Th>Node</Th>
                <Th>Requested by</Th>
                <Th>Created</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {proxyJobs.map((j) => (
                <JobRow key={j.uuid} job={j} />
              ))}
            </tbody>
          </Table>
        </Panel>
      </div>
      {creating && <NewJobModal onClose={() => setCreating(false)} />}
    </div>
  );
}
