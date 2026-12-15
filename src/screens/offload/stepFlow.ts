import type { OffloadLayout, PlanPreview } from "@/api/types";
import { MAX_EXCLUDED } from "./registration";

// Which steps the wizard shows, and what keeps each one's Continue disabled. Pure, for tests.

export type StepId = "mode" | "details" | "review" | "destinations" | "copy";

export const STEP_LABELS: Record<StepId, string> = {
  mode: "Mode",
  details: "Details",
  review: "Review",
  destinations: "Destinations",
  copy: "Copy",
};

/**
 * Camera card asks for the values the rules need (Details); As-is never does. A source too big to
 * preview inline is registered first, which needs its destinations, so they come before the plan.
 */
export function stepsFor(layout: OffloadLayout, big: boolean): StepId[] {
  const plan: StepId[] = layout === "rules" ? ["details", "review"] : ["review"];
  return big
    ? ["mode", "destinations", ...plan, "copy"]
    : ["mode", ...plan, "destinations", "copy"];
}

export const nextStep = (steps: StepId[], step: StepId): StepId =>
  steps[Math.min(steps.indexOf(step) + 1, steps.length - 1)];

export const previousStep = (steps: StepId[], step: StepId): StepId =>
  steps[Math.max(steps.indexOf(step) - 1, 0)];

/** Why Details can't continue: a value the rules need is still missing. */
export function detailsBlock(preview: PlanPreview | undefined): string | null {
  if (!preview) return "Checking the project's folder rules…";
  const missing = preview.missing_variables;
  if (missing.length > 0) return `Still needed: ${missing.map((m) => m.label).join(", ")}.`;
  return null;
}

/** Why Review can't continue: more "Send to…" choices than the server takes. */
export function overridesBlock(overrides: number): string | null {
  if (overrides <= MAX_EXCLUDED) return null;
  return `Too many separate "Send to…" choices (${overrides}; at most ${MAX_EXCLUDED}).`;
}

/** Why Review can't continue: nothing to copy, a conflict, or too many separate exclusions. */
export function reviewBlock(
  preview: PlanPreview | undefined,
  excluded: number,
  overrides = 0,
): string | null {
  return overridesBlock(overrides) ?? planBlock(preview, excluded);
}

function planBlock(preview: PlanPreview | undefined, excluded: number): string | null {
  if (excluded > MAX_EXCLUDED) {
    return `Too many separate deselections (${excluded}; at most ${MAX_EXCLUDED}). Deselect whole folders instead.`;
  }
  if (!preview) return "Waiting for the plan…";
  if (preview.missing_variables.length > 0) return detailsBlock(preview);
  if (preview.conflicts.length > 0) {
    return "Some files would land where another roll's files already are: deselect them first.";
  }
  if (!preview.files_by_plan_state.planned) return "Nothing is selected to copy.";
  return preview.ready ? null : "The plan isn't ready yet.";
}
