import type { PlanPreview } from "@/api/types";
import { PlanFolders, planSummary } from "./PlanPreview";
import { PlanList } from "./PlanList";
import type { PlanItem } from "./planItems";

// The plan before anything is copied: where things go (per target folder and asset type), and
// every clip and file, selectable. A deselected row is still registered, just not copied.

interface ReviewStepProps {
  preview?: PlanPreview;
  /** The roll name, once the server has given one (as-is: derived on registration). */
  rollName: string | null;
  items: PlanItem[];
  excluded: ReadonlySet<string>;
  onExcludedChange: (next: Set<string>) => void;
}

function Conflicts({ paths }: { paths: string[] }) {
  if (paths.length === 0) return null;
  return (
    <div className="rounded-md bg-err/10 px-2.5 py-1.5 text-[11px] text-err">
      These would land where another roll's files already are. Deselect them (or, for a camera card,
      change the roll, camera or day):
      <ul className="mt-1 font-mono">
        {paths.map((p) => (
          <li key={p} className="break-all">
            {p}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ReviewStep({
  preview,
  rollName,
  items,
  excluded,
  onExcludedChange,
}: ReviewStepProps) {
  return (
    <div className="flex flex-col gap-3">
      {preview ? (
        <>
          <p className="text-xs text-muted">{planSummary(preview)}</p>
          {rollName && (
            <p className="text-xs text-muted">
              Roll <span className="font-mono">{rollName}</span>
            </p>
          )}
          <PlanFolders folders={preview.folders} />
          <Conflicts paths={preview.conflicts} />
        </>
      ) : (
        <p className="text-xs text-muted">Building the plan…</p>
      )}
      <p className="text-[11px] text-faint">
        Deselected files are registered with the server but not copied.
      </p>
      <PlanList items={items} excluded={excluded} onExcludedChange={onExcludedChange} />
    </div>
  );
}
