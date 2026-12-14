import type { TargetCheck } from "../../../shared/copyd";
import type { PlanItem } from "./planItems";

// What the target check found, in the terms the wizard shows: pure helpers, for tests.

export interface ExistingSummary {
  /** Planned files already at one destination or more. */
  files: number;
  identical: number;
  different: number;
  /** Destinations where something would be replaced / differs. */
  existingOn: string[];
  differentOn: string[];
}

export const hasExisting = (check: TargetCheck): boolean =>
  check.destinations.some((d) => d.identical + d.different > 0);

export function existingSummary(check: TargetCheck): ExistingSummary {
  const d = check.destinations;
  return {
    files: check.existing.length,
    identical: d.reduce((n, x) => n + x.identical, 0),
    different: d.reduce((n, x) => n + x.different, 0),
    existingOn: d.filter((x) => x.identical + x.different > 0).map((x) => x.label),
    differentOn: d.filter((x) => x.different > 0).map((x) => x.label),
  };
}

/** "NAS", "NAS and SHUTTLE_07", "NAS, A and B". */
export function joinLabels(labels: string[]): string {
  if (labels.length < 2) return labels.join("");
  return `${labels.slice(0, -1).join(", ")} and ${labels.at(-1)}`;
}

/** The overwrite button names how many files and where. */
export function overwriteLabel(s: ExistingSummary): string {
  const n = s.identical + s.different;
  return `Overwrite ${n} file${n === 1 ? "" : "s"} on ${joinLabels(s.existingOn)}`;
}

/**
 * The excluded set with every row holding an existing target added. A clip is one row (the
 * server copies or skips a clip whole), so one existing file leaves out its whole clip.
 */
export function excludeExisting(
  items: readonly PlanItem[],
  excluded: ReadonlySet<string>,
  check: TargetCheck,
): Set<string> {
  const existing = new Set(check.existing.map((e) => e.path));
  const next = new Set(excluded);
  for (const item of items) {
    if (item.paths.some((p) => existing.has(p))) next.add(item.key);
  }
  return next;
}
