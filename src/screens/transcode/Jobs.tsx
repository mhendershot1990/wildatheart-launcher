import { useState } from "react";
import { Cpu, Plus, Sparkles } from "lucide-react";
import { useCancelProxyJob } from "@/api/mutations";
import { usePresets, useProxyJobs, useRenderNodes } from "@/api/queries";
import type { ProxyJob } from "@/api/types";
import { Button } from "@/components/ui/Button";
import { PageHeader, Panel, PanelHeader, Stat } from "@/components/ui/Panel";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { QueryState } from "@/components/ui/QueryState";
import { Dot, StatusPill } from "@/components/ui/StatusPill";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { formatTime } from "@/lib/format";
import { useProjectId } from "@/state/project";
import { NewJobModal } from "./NewJobModal";

const ACTIVE = ["queued", "claimed", "rendering"];
const HEADERS = ["Preset", "Status", "Prio", "Progress", "Node", "Requested by", "Created", ""];

function RenderNodes() {
  const nodes = useRenderNodes();
  return (
    <Panel>
      <PanelHeader title="Render nodes" meta="Workstations running the headless Resolve worker" />
      <QueryState
        query={nodes}
        isEmpty={(rows) => rows.length === 0}
        empty={{ icon: <Cpu size={24} />, title: "No render nodes registered" }}
      >
        {(rows) => (
          <div className="grid grid-cols-3 gap-3 p-4">
            {rows.map((n) => (
              <div
                key={n.uuid}
                className="flex items-center gap-3 rounded-md border border-line px-3 py-2.5"
              >
                <Cpu size={16} className="text-muted" />
                <div className="min-w-0 flex-1">
                  <div className="font-mono text-xs font-medium">{n.display_name}</div>
                  <div className="text-[11px] text-faint">
                    {n.last_seen_at ? `Seen ${formatTime(n.last_seen_at)}` : "Never seen"}
                  </div>
                </div>
                <span className="flex items-center gap-1.5 text-[11px] text-muted">
                  <Dot tone={n.current_job ? "accent" : "ok"} pulse={Boolean(n.current_job)} />
                  {n.current_job ? "Rendering" : "Idle"}
                </span>
              </div>
            ))}
          </div>
        )}
      </QueryState>
    </Panel>
  );
}

function JobRow({ job, presetName }: { job: ProxyJob; presetName: string }) {
  const cancel = useCancelProxyJob(useProjectId());
  const { items } = job;
  const tone =
    job.status === "completed_with_errors" ? "bg-warn" : job.progress === 1 ? "bg-ok" : "bg-accent";
  return (
    <Tr>
      <Td>{presetName}</Td>
      <Td>
        <StatusPill status={job.status} />
      </Td>
      <Td className="tabular-nums">{job.priority}</Td>
      <Td className="w-56">
        <ProgressBar value={job.progress} tone={tone} />
        <div className="mt-1 text-[11px] text-faint">
          {items.completed}/{items.total} done
          {items.failed ? ` · ${items.failed} failed` : ""}
          {items.skipped ? ` · ${items.skipped} skipped` : ""}
        </div>
      </Td>
      <Td className="font-mono text-muted">{job.claimed_by ?? "—"}</Td>
      <Td className="text-muted">{job.requested_by}</Td>
      <Td className="text-muted">{formatTime(job.created_at)}</Td>
      <Td className="text-right">
        {ACTIVE.includes(job.status) && (
          <Button size="sm" variant="ghost" onClick={() => cancel.mutate(job.uuid)}>
            Cancel
          </Button>
        )}
      </Td>
    </Tr>
  );
}

function Summary({ jobs }: { jobs: ProxyJob[] }) {
  const count = (statuses: string[]) => jobs.filter((j) => statuses.includes(j.status)).length;
  return (
    <div className="grid grid-cols-4 gap-3">
      <Stat label="Rendering" value={count(["rendering", "claimed"])} tone="text-accent" />
      <Stat label="Queued" value={count(["queued"])} />
      <Stat
        label="Completed"
        value={count(["completed", "completed_with_errors"])}
        tone="text-ok"
      />
      <Stat
        label="With errors"
        value={count(["completed_with_errors", "failed"])}
        tone="text-err"
      />
    </div>
  );
}

export function Jobs() {
  const projectId = useProjectId();
  const jobs = useProxyJobs(projectId);
  const presets = usePresets().data ?? [];
  const [creating, setCreating] = useState(false);
  const presetName = (uuid: string) => presets.find((p) => p.uuid === uuid)?.name ?? "—";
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
        <Summary jobs={jobs.data ?? []} />
        <RenderNodes />
        <Panel>
          <PanelHeader title="Queue" meta="Highest priority first" />
          <QueryState
            query={jobs}
            isEmpty={(rows) => rows.length === 0}
            empty={{ icon: <Sparkles size={24} />, title: "No transcode jobs yet" }}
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
                  {rows.map((j) => (
                    <JobRow key={j.uuid} job={j} presetName={presetName(j.preset_uuid)} />
                  ))}
                </tbody>
              </Table>
            )}
          </QueryState>
        </Panel>
      </div>
      {creating && <NewJobModal onClose={() => setCreating(false)} />}
    </div>
  );
}
