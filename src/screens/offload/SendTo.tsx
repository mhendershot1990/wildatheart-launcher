import type { PathProfile } from "@/api/types";
import { Select } from "@/components/ui/Field";
import type { PlanItem, RowOverrides } from "./planItems";

// The wizard's per-row "Send to…" choice: copy this clip into a chosen path profile instead of
// the one the project's copy rules would pick. It only applies to this offload.

/** What the list needs to offer the choice (rules layout only). */
export interface SendToProps {
  profiles: PathProfile[];
  chosen: RowOverrides;
  /** The server's resolved target folder per override path (PlanPreview.overrides). */
  targets: ReadonlyMap<string, string | null>;
  /** `profile` null: back to the project's rules. */
  onChoose: (rowKey: string, profile: string | null) => void;
}

export const RULES = "";

function targetText(target: string | null | undefined): string {
  if (target === undefined) return "…";
  if (target === null) return "needs a missing value";
  return target === "" ? "(project folder)" : target;
}

interface CellProps {
  item: PlanItem;
  profiles: PathProfile[];
  value: string | undefined;
  target: string | null | undefined;
  onChoose: SendToProps["onChoose"];
}

/** A dropdown (stopping clicks, so choosing never toggles the row) with the resulting folder. */
export function SendToCell({ item, profiles, value, target, onChoose }: CellProps) {
  return (
    <div className="flex flex-col gap-1" onClick={(e) => e.stopPropagation()}>
      <div className="flex items-center gap-1.5">
        <Select
          aria-label={`Send ${item.key} to`}
          value={value ?? RULES}
          onChange={(e) => onChoose(item.key, e.target.value || null)}
        >
          <option value={RULES}>By the project's rules</option>
          {profiles.map((p) => (
            <option key={p.key} value={p.key}>
              {p.label} ({p.key})
            </option>
          ))}
        </Select>
        {value && (
          <>
            <span className="rounded bg-accent/10 px-1.5 py-0.5 text-[10px] text-accent">
              overridden
            </span>
            <button
              type="button"
              className="text-[11px] text-muted underline"
              aria-label={`Reset ${item.key} to the project's rules`}
              onClick={() => onChoose(item.key, null)}
            >
              Reset
            </button>
          </>
        )}
      </div>
      {value && (
        <span className="font-mono text-[11px] break-all text-muted">{targetText(target)}</span>
      )}
    </div>
  );
}
