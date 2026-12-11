import { useState } from "react";
import { CheckCircle2, ShieldCheck, Upload, XCircle } from "lucide-react";
import { useLookups, type Lookups } from "@/api/lookups";
import { useCancelOffload } from "@/api/mutations";
import { useOffload, useOffloads } from "@/api/queries";
import type { OffloadDetail, OffloadSummary } from "@/api/types";
import { Button } from "@/components/ui/Button";
import { PageHeader, Panel, PanelHeader } from "@/components/ui/Panel";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { QueryState } from "@/components/ui/QueryState";
import { StatusPill } from "@/components/ui/StatusPill";
import { Segmented } from "@/components/ui/Tabs";
import { dayLabel, formatBytes, formatTime } from "@/lib/format";
import { useProjectId } from "@/state/project";
import { IssueRow } from "./IssueRow";

const FINAL = ["completed", "canceled"];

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

function Destinations({ o }: { o: OffloadDetail }) {
  return (
    <div className="flex flex-col gap-3 px-4 py-3">
      {o.destinations.map((d) => (
        <div
          key={`${d.label}-${d.attempt}`}
          className="grid grid-cols-[120px_1fr_140px_90px] items-center gap-3 text-xs"
        >
          <span className="font-medium">
            {d.label}
            {d.attempt > 1 && <span className="ml-1 text-faint">#{d.attempt}</span>}
          </span>
          <div>
            <ProgressBar
              value={(d.bytes_copied ?? 0) / Math.max(o.expected_bytes, 1)}
              tone={d.state === "Failed" ? "bg-err" : d.state ? "bg-ok" : "bg-info"}
            />
            <div className="mt-1 truncate font-mono text-[10.5px] text-faint">
              {d.absolute_destination_path}
            </div>
          </div>
          <span className="text-right tabular-nums text-muted">
            {formatBytes(d.bytes_copied ?? 0)} / {formatBytes(o.expected_bytes)}
          </span>
          <span className="text-right">
            <StatusPill status={d.state ?? "copying"} />
          </span>
        </div>
      ))}
    </div>
  );
}

function offloadMeta(summary: OffloadSummary, lookups: Lookups): string {
  const roll = lookups.roll(summary.roll_uuid);
  const camera = roll ? lookups.camera(roll.camera_uuid) : undefined;
  const day = roll ? lookups.day(roll.shoot_day_uuid) : undefined;
  return [
    `Cam ${camera?.label ?? "—"}`,
    dayLabel(day?.day_number),
    `${summary.expected_file_count} files`,
    formatBytes(summary.expected_bytes),
    summary.started_by,
    summary.started_at ? formatTime(summary.started_at) : "not started",
  ].join(" · ");
}

function OffloadCard({ summary }: { summary: OffloadSummary }) {
  const projectId = useProjectId();
  const detail = useOffload(summary.uuid).data;
  const cancel = useCancelOffload(projectId);
  const lookups = useLookups(projectId);
  const roll = lookups.roll(summary.roll_uuid);
  const meta = offloadMeta(summary, lookups);
  return (
    <Panel>
      <PanelHeader
        title={
          <span className="flex items-center gap-2">
            <span className="font-mono">{roll?.name ?? "Roll"}</span>
            <StatusPill status={summary.status} />
          </span>
        }
        meta={meta}
        actions={
          <>
            <SafeBadge status={summary.status} />
            {!FINAL.includes(summary.status) && (
              <Button size="sm" variant="ghost" onClick={() => cancel.mutate(summary.uuid)}>
                Cancel
              </Button>
            )}
          </>
        }
      />
      {detail && <Destinations o={detail} />}
      {detail?.issues.map((i) => (
        <IssueRow key={i.uuid} issue={i} offload={detail} />
      ))}
    </Panel>
  );
}

export function Offloads() {
  const projectId = useProjectId();
  const offloads = useOffloads(projectId);
  const [filter, setFilter] = useState<"active" | "all">("active");
  const shown = (offloads.data ?? []).filter((o) => filter === "all" || !FINAL.includes(o.status));
  return (
    <div className="flex-1 overflow-auto">
      <PageHeader
        title="Offloads"
        subtitle="Live status from OffShoot, reconciled by the server against each card's manifest."
        actions={
          <Segmented
            tabs={[
              { id: "active", label: "Needs attention" },
              { id: "all", label: "All" },
            ]}
            value={filter}
            onChange={setFilter}
          />
        }
      />
      <QueryState
        query={offloads}
        isEmpty={() => shown.length === 0}
        empty={
          filter === "active"
            ? {
                icon: <ShieldCheck size={28} />,
                title: "Nothing needs attention",
                body: "Every offload is complete.",
              }
            : {
                icon: <Upload size={28} />,
                title: "No offloads yet",
                body: "Insert a card and start one from Volumes.",
              }
        }
      >
        {() => (
          <div className="flex flex-col gap-3 px-6 pb-6">
            {shown.map((o) => (
              <OffloadCard key={o.uuid} summary={o} />
            ))}
          </div>
        )}
      </QueryState>
    </div>
  );
}
