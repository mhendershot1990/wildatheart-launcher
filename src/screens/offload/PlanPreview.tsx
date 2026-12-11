import { useMemo } from "react";
import { FileStack } from "lucide-react";
import { copyJobFor, jobsFor, useCopydJobs } from "@/api/copyd";
import { useOffloadPlan } from "@/api/queries";
import { QueryState } from "@/components/ui/QueryState";
import { formatBytes } from "@/lib/format";
import { formatLabel } from "@/lib/status";
import type { CommitOut, ScanSummary, StartedOffload } from "../../../shared/copyd";
import { JobProgress } from "./JobProgress";
import { PlanList } from "./PlanList";
import { planItems } from "./planItems";

const NONE: ReadonlySet<string> = new Set();

function Rows({ rows }: { rows: Array<[string, string]> }) {
  return (
    <div className="divide-y divide-line rounded-md border border-line">
      {rows.map(([k, v]) => (
        <div key={k} className="flex gap-4 px-3 py-2 text-xs">
          <span className="w-32 shrink-0 text-faint">{k}</span>
          <span className="min-w-0 font-mono break-all">{v}</span>
        </div>
      ))}
    </div>
  );
}

export function planRows(scan: ScanSummary, commit: CommitOut): Array<[string, string]> {
  const by = commit.files_by_plan_state;
  const latest = new Map(commit.offload.destinations.map((d) => [d.label, d]));
  return [
    ["Source", commit.offload.source_root],
    ["Card", `${formatLabel(commit.card_format)} · ${commit.clip_count} clips`],
    ["Scanned", `${scan.fileCount} files · ${formatBytes(scan.totalBytes)}`],
    [
      "Plan",
      `${by.planned ?? 0} to copy · ${by.in_place ?? 0} indexed in place · ${by.not_planned ?? 0} skipped`,
    ],
    ...[...latest.values()].map((d): [string, string] => [d.label, d.absolute_destination_path]),
  ];
}

function PlanFiles(props: Omit<PlanPreviewProps, "scan">) {
  const plan = useOffloadPlan(props.commit.offload.uuid);
  const items = useMemo(() => planItems(plan.data ?? []), [plan.data]);
  return (
    <QueryState
      query={plan}
      isEmpty={(lines) => lines.length === 0}
      empty={{ icon: <FileStack size={28} />, title: "The plan has no files" }}
    >
      {() => (
        <PlanList
          items={items}
          excluded={props.excluded ?? NONE}
          onExcludedChange={props.onExcludedChange}
        />
      )}
    </QueryState>
  );
}

export interface PlanPreviewProps {
  scan: ScanSummary;
  commit: CommitOut;
  /**
   * Rows left out of the copy: clip names when the plan groups files into clips, otherwise
   * card-relative file paths (see PlanItem.key). Defaults to none.
   */
  excluded?: ReadonlySet<string>;
  /** Makes the rows selectable; called with the new excluded set. Omit for a read-only list. */
  onExcludedChange?: (next: Set<string>) => void;
}

/** The server's plan for the registered card, shown before anything is copied. */
export function PlanPreview({ scan, commit, excluded, onExcludedChange }: PlanPreviewProps) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-muted">
        Registered with the server as roll{" "}
        <span className="font-mono">{commit.offload.roll_name}</span>. Nothing has been copied yet.
      </p>
      <Rows rows={planRows(scan, commit)} />
      <PlanFiles commit={commit} excluded={excluded} onExcludedChange={onExcludedChange} />
    </div>
  );
}

/** Live progress of the jobs just started; falls back to the start response until events arrive. */
export function CopyingStep({ started }: { started: StartedOffload }) {
  const jobs = useCopydJobs().data;
  const live = jobsFor(jobs, started.offloadUuid);
  const copy = copyJobFor(jobs, started.offloadUuid) ?? started.copyJob;
  const index = live.find((j) => j.mode === "index") ?? started.indexJob;
  return (
    <div className="flex flex-col gap-4">
      <JobProgress job={copy} />
      {index && <JobProgress job={index} />}
      {started.indexError && (
        <p className="text-[11px] text-warn">In-place index didn't start: {started.indexError}</p>
      )}
      <p className="text-[11px] text-faint">
        The copy keeps running if you close this. Follow it, retry or cancel it under Offloads.
      </p>
    </div>
  );
}
