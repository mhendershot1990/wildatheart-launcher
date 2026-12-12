import { copyJobFor, jobsFor, useCopydJobs } from "@/api/copyd";
import type { PlanFolder, PlanPreview } from "@/api/types";
import { Table, Td, Th } from "@/components/ui/Table";
import { formatBytes } from "@/lib/format";
import { formatLabel, labelFor } from "@/lib/status";
import type { CommitOut, StartedOffload } from "../../../shared/copyd";
import { JobProgress } from "./JobProgress";

function folderName(folder: PlanFolder): string {
  if (folder.action !== "copy") return "—";
  if (folder.target_folder === null) return "(needs a missing value)";
  return folder.target_folder === "" ? "(project folder)" : folder.target_folder;
}

/** One line per target folder, asset type and action: where the copy will put things. */
export function PlanFolders({ folders }: { folders: PlanFolder[] }) {
  return (
    <div className="max-h-48 overflow-auto rounded-md border border-line">
      <Table>
        <thead>
          <tr>
            <Th>Target folder</Th>
            <Th>Type</Th>
            <Th>Action</Th>
            <Th>Files</Th>
            <Th>Size</Th>
          </tr>
        </thead>
        <tbody>
          {folders.map((f) => (
            <tr key={`${f.action}|${f.asset_type}|${f.profile}|${f.target_folder}`}>
              <Td className="font-mono break-all">{folderName(f)}</Td>
              <Td className="text-muted">{f.asset_type}</Td>
              <Td className="text-muted">{labelFor(f.action)}</Td>
              <Td className="tabular-nums text-muted">{f.file_count}</Td>
              <Td className="tabular-nums text-muted">{formatBytes(f.bytes)}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </div>
  );
}

/** "Card · clips · files · to copy" for the review step. */
export function planSummary(preview: PlanPreview): string {
  const by = preview.files_by_plan_state;
  return [
    `${formatLabel(preview.card_format)} · ${preview.clip_count} clips`,
    `${preview.file_count} files · ${formatBytes(preview.bytes)}`,
    `${by.planned ?? 0} to copy · ${by.in_place ?? 0} indexed in place · ${by.not_planned ?? 0} not copied`,
  ].join(" — ");
}

/** Live progress of the jobs just started; falls back to the start response until events arrive. */
export function CopyingStep({ started, commit }: { started: StartedOffload; commit?: CommitOut }) {
  const jobs = useCopydJobs().data;
  const live = jobsFor(jobs, started.offloadUuid);
  const copy = copyJobFor(jobs, started.offloadUuid) ?? started.copyJob;
  const index = live.find((j) => j.mode === "index") ?? started.indexJob;
  return (
    <div className="flex flex-col gap-4">
      {commit && (
        <p className="text-xs text-muted">
          Registered as roll <span className="font-mono">{commit.offload.roll_name}</span>.
        </p>
      )}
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
