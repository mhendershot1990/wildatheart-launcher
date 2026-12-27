import type { PlanFolder, PlanPreview } from "@/api/types";
import { Table, Td, Th } from "@/components/ui/Table";
import { formatBytes } from "@/lib/format";
import { formatLabel } from "@/lib/status";
import { Places } from "./Places";
import { Problems } from "./Problems";
import type { Setup } from "./setup";
import type { Wizard } from "./useWizard";

// The plan before anything is copied: where every file lands and what is left out.

const ACTIONS: Record<PlanFolder["action"], string> = {
  copy: "Copy",
  skip: "Skipped",
  in_place: "Left in place",
  wait: "Waits",
};

function targetName(folder: PlanFolder): string {
  if (folder.action !== "copy") return "—";
  if (folder.target_folder === null) return "(not settled yet)";
  return folder.target_folder || "(project folder)";
}

const jobName = (folder: PlanFolder, setup: Setup) =>
  folder.action === "copy"
    ? folder.workflow
      ? setup.workflowLabel(folder.workflow)
      : "By hand"
    : "—";

function PlanFolders({ folders, setup }: { folders: PlanFolder[]; setup: Setup }) {
  return (
    <div className="max-h-72 overflow-auto rounded-md border border-line">
      <Table>
        <thead>
          <tr>
            {["Lands in", "Tag", "Action", "Copy job", "Files", "Size"].map((h) => (
              <Th key={h}>{h}</Th>
            ))}
          </tr>
        </thead>
        <tbody>
          {folders.map((f) => (
            <tr
              key={[f.action, f.asset_type, f.path_template, f.workflow, f.target_folder].join("|")}
            >
              <Td className="font-mono text-xs break-all">{targetName(f)}</Td>
              <Td className="text-muted">
                {f.asset_type ? setup.typeLabel(f.asset_type) : "No tag"}
              </Td>
              <Td className="text-muted">{ACTIONS[f.action]}</Td>
              <Td className="text-muted">{jobName(f, setup)}</Td>
              <Td className="tabular-nums text-muted">{f.file_count.toLocaleString("en-US")}</Td>
              <Td className="tabular-nums text-muted">{formatBytes(f.bytes)}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </div>
  );
}

function planSummary(preview: PlanPreview): string {
  const by = preview.files_by_plan_state;
  const counts = [
    `${by.planned ?? 0} to copy`,
    by.in_place && `${by.in_place} left in place`,
    `${by.not_planned ?? 0} skipped`,
    by.waiting && `${by.waiting} waiting`,
  ];
  return [
    `${formatLabel(preview.card_format)} · ${preview.clip_count} clips`,
    `${preview.file_count} files · ${formatBytes(preview.bytes)}`,
    counts.filter(Boolean).join(" · "),
  ].join(" — ");
}

export function ReviewStep({ w }: { w: Wizard }) {
  const { preview, setup } = w;
  if (!preview) return w.problem ? null : <p className="text-xs text-muted">Building the plan…</p>;
  const waiting = preview.files_by_plan_state.waiting ?? 0;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-muted">{planSummary(preview)}</p>
      <PlanFolders folders={preview.folders} setup={setup} />
      {waiting > 0 && (
        <p role="note" className="rounded-md bg-warn/10 px-2.5 py-2 text-xs text-warn">
          {waiting.toLocaleString("en-US")} files stay only on the source until a later copy job:
          they have no tag or no path yet. You can copy them later from Offloads.
        </p>
      )}
      <Problems w={w} />
      {w.big && <Places w={w} />}
    </div>
  );
}
