import { useState } from "react";
import { AlertTriangle, CheckCircle2, RotateCcw, ShieldCheck, XCircle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { EmptyState, PageHeader, Panel, PanelHeader } from "@/components/ui/Panel";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { StatusPill } from "@/components/ui/StatusPill";
import { Segmented } from "@/components/ui/Tabs";
import { useNotWired } from "@/components/ui/Toast";
import { formatBytes, formatTime } from "@/lib/format";
import { offloads } from "@/mock/offload";
import type { Offload, OffloadIssue } from "@/types/api";

const FINAL = ["completed", "canceled"];

function IssueRow({ issue }: { issue: OffloadIssue }) {
  const notWired = useNotWired();
  return (
    <div className="flex items-center gap-3 border-t border-line px-4 py-2 text-xs">
      <AlertTriangle size={14} className={issue.severity === "error" ? "text-err" : "text-warn"} />
      <span className="font-mono text-[11px] text-muted">{issue.kind}</span>
      <span className="flex-1">
        {issue.message}
        {issue.file && <span className="ml-1 font-mono text-faint">{issue.file}</span>}
      </span>
      {issue.destination && (
        <Button size="sm" icon={<RotateCcw size={12} />} onClick={notWired("Retry transfer")}>
          Retry
        </Button>
      )}
      <Button size="sm" variant="ghost" onClick={notWired("Acknowledge issue")}>
        Acknowledge
      </Button>
      <Button size="sm" variant="ghost" onClick={notWired("Accept issue")}>
        Accept…
      </Button>
    </div>
  );
}

function SafeBadge({ o }: { o: Offload }) {
  if (o.status === "completed")
    return (
      <span className="flex items-center gap-1 text-xs font-medium text-ok">
        <ShieldCheck size={14} /> Safe to format
      </span>
    );
  if (o.status === "completed_with_warnings")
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

function OffloadCard({ o }: { o: Offload }) {
  const notWired = useNotWired();
  return (
    <Panel>
      <PanelHeader
        title={
          <span className="flex items-center gap-2">
            <span className="font-mono">{o.roll}</span>
            <StatusPill status={o.status} />
          </span>
        }
        meta={`Cam ${o.camera} · Day ${o.day_number} · ${o.expected_file_count} files · ${formatBytes(o.expected_bytes)} · ${o.started_by} · ${formatTime(o.started_at)}`}
        actions={
          <>
            <SafeBadge o={o} />
            {!FINAL.includes(o.status) && (
              <Button size="sm" variant="ghost" onClick={notWired("Cancel offload")}>
                Cancel
              </Button>
            )}
          </>
        }
      />
      <div className="flex flex-col gap-3 px-4 py-3">
        {o.destinations.map((d) => (
          <div
            key={d.label}
            className="grid grid-cols-[120px_1fr_140px_90px] items-center gap-3 text-xs"
          >
            <span className="font-medium">
              {d.label}
              {d.attempt > 1 && <span className="ml-1 text-faint">#{d.attempt}</span>}
            </span>
            <div>
              <ProgressBar
                value={d.bytes_copied / o.expected_bytes}
                tone={d.state === "Failed" ? "bg-err" : d.state ? "bg-ok" : "bg-info"}
              />
              <div className="mt-1 truncate font-mono text-[10.5px] text-faint">
                {d.absolute_destination_path}
              </div>
            </div>
            <span className="text-right tabular-nums text-muted">
              {formatBytes(d.bytes_copied)} / {formatBytes(o.expected_bytes)}
            </span>
            <span className="text-right">
              {d.state ? <StatusPill status={d.state} /> : <StatusPill status="copying" />}
            </span>
          </div>
        ))}
      </div>
      {o.issues.map((i) => (
        <IssueRow key={i.uuid} issue={i} />
      ))}
    </Panel>
  );
}

export function Offloads() {
  const [filter, setFilter] = useState<"active" | "all">("active");
  const shown = offloads.filter((o) => filter === "all" || !FINAL.includes(o.status));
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
      <div className="flex flex-col gap-3 px-6 pb-6">
        {shown.length === 0 && (
          <EmptyState icon={<ShieldCheck size={28} />} title="All cards secured" />
        )}
        {shown.map((o) => (
          <OffloadCard key={o.uuid} o={o} />
        ))}
      </div>
    </div>
  );
}
