import { copyJobFor, jobsFor, useCopydJobs } from "@/api/copyd";
import { formatBytes } from "@/lib/format";
import { formatLabel } from "@/lib/status";
import type { CommitOut, ScanSummary, StartedOffload } from "../../../shared/copyd";
import { JobProgress } from "./JobProgress";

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

/** The server's plan for the registered card, shown before anything is copied. */
export function PlanPreview({ scan, commit }: { scan: ScanSummary; commit: CommitOut }) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-muted">
        Registered with the server as roll{" "}
        <span className="font-mono">{commit.offload.roll_name}</span>. Nothing has been copied yet.
      </p>
      <Rows rows={planRows(scan, commit)} />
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
