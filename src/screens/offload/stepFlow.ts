import type { PlanPreview, Workflow } from "@/api/types";
import { recorderProblem } from "../transcode/jobForm";
import { LOCATIONS_KEY, unmountedFor } from "./destinations";
import { HAND, MAX_PATHS, rollProblem, type JobSettings, type WizardForm } from "./registration";

// The wizard's steps, and what keeps its button disabled. Pure, for tests.

export const STEPS = ["setup", "check"] as const;
export type StepId = (typeof STEPS)[number] | "copy";

export const STEP_LABELS: Record<(typeof STEPS)[number], string> = {
  setup: "Set up",
  check: "Check and copy",
};

export interface StepContext {
  form: WizardForm;
  /** Copying the rest of an offload: it has its roll already. */
  rest: boolean;
  scanned: boolean;
  /** The source only wraps a folder of the same name: which one to use isn't chosen yet. */
  nested: boolean;
  preview?: PlanPreview;
  /** The preview shown is for values that have changed since. */
  checking: boolean;
  /** Too many files to preview before they are registered. */
  big: boolean;
  excluded: number;
  jobs: Array<{ key: string; settings: JobSettings }>;
  workflows: Workflow[];
  typeLabel: (key: string) => string;
}

const jobLabel = (key: string, workflows: Workflow[]) =>
  key === HAND ? "these files" : (workflows.find((w) => w.uuid === key)?.label ?? key);

function tooMany(ctx: StepContext): string | null {
  const max = MAX_PATHS.toLocaleString("en-US");
  if (ctx.excluded > MAX_PATHS) return `Too many separate skips (at most ${max}): skip folders.`;
  if (Object.keys(ctx.form.tags).length > MAX_PATHS)
    return `Too many separate changes (at most ${max}): change whole folders instead.`;
  return null;
}

/** Every job has files of its own, and there is one (or only skips are left to save). */
function jobsBlock(preview: PlanPreview, ctx: StepContext): string | null {
  if (preview.clashes.length > 0) return "Several workflows want the same files: pick one.";
  const empty = preview.jobs.find((job) => job.file_count === 0);
  if (empty) {
    return `${jobLabel(empty.workflow ?? HAND, ctx.workflows)} takes none of these files: set it back to None.`;
  }
  if (preview.jobs.length > 0 || (ctx.rest && preview.ready)) return null;
  return "Nothing to copy yet: choose a path for some files, or a workflow.";
}

/** A Full workflow needs a verified copy on the locations, and a machine with Resolve. */
function resolveBlock({ resolve, destinations, verify }: JobSettings, job: string): string | null {
  if (!resolve) return null;
  if (!destinations.includes(LOCATIONS_KEY) || verify === "none")
    return `${job} goes on to Resolve: copy to its paths' locations with a verification, or turn "Then run in Resolve" off.`;
  if (!resolve.target) return `No machine can run the Resolve part of ${job}: turn it off for now.`;
  return recorderProblem(resolve);
}

/** What keeps one copy job from starting, or null. */
export function jobBlock(ctx: StepContext, { key, settings }: StepContext["jobs"][number]) {
  const job = jobLabel(key, ctx.workflows);
  const { destinations } = settings;
  if (destinations.length === 0) return `Choose where to copy ${job}.`;
  if (destinations.length > 8) return `At most 8 places to copy ${job} to.`;
  const unmounted = destinations.includes(LOCATIONS_KEY) ? unmountedFor(ctx.preview, key) : [];
  if (unmounted.length === 0) return resolveBlock(settings, job);
  return `This Mac has no folder for ${unmounted.join(", ")}. Set it in Settings → This Mac, or change where ${job} go.`;
}

const destinationsBlock = (ctx: StepContext) =>
  ctx.jobs.map((job) => jobBlock(ctx, job)).find((block) => block !== null) ?? null;

/** The first thing the plan still needs, in words. */
function needsBlock(preview: PlanPreview, typeLabel: (key: string) => string): string | null {
  if (preview.ready) return null;
  if (preview.missing_variables.length > 0)
    return `Still needed: ${preview.missing_variables.map((v) => v.label).join(", ")}.`;
  if (preview.untagged.length > 0) return "Some files still need an asset type.";
  if (preview.unplaced.length > 0)
    return `Choose a path for ${preview.unplaced.map((u) => typeLabel(u.asset_type)).join(", ")}.`;
  return "Some files would land in the same place.";
}

/** What the form still needs, before the plan is looked at. */
function formBlock(ctx: StepContext): string | null {
  if (ctx.nested) return "Choose which folder to use.";
  return (ctx.rest ? null : rollProblem(ctx.form)) ?? tooMany(ctx);
}

function planBlock(step: StepId, ctx: StepContext): string | null {
  const { preview, checking } = ctx;
  if (checking) return "Checking the plan…";
  if (preview)
    return jobsBlock(preview, ctx) ?? needsBlock(preview, ctx.typeLabel) ?? destinationsBlock(ctx);
  return ctx.big && step === "setup" ? destinationsBlock(ctx) : "Checking the plan…";
}

export function blockFor(step: StepId, ctx: StepContext): string | null {
  if (step === "copy" || !ctx.scanned) return null;
  return formBlock(ctx) ?? planBlock(step, ctx);
}
