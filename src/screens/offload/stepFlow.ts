import type { PlanPreview, Workflow } from "@/api/types";
import { recorderProblem } from "../transcode/jobForm";
import { LOCATIONS_KEY, unmountedFor } from "./destinations";
import { HAND, MAX_PATHS, rollProblem, type JobSettings, type WizardForm } from "./registration";

// The wizard's steps, and what keeps each one's Continue disabled. Pure, for tests.

export const STEPS = ["source", "files", "destinations", "review", "copy"] as const;
export type StepId = (typeof STEPS)[number];

export const STEP_LABELS: Record<StepId, string> = {
  source: "Source",
  files: "Files",
  destinations: "Destinations",
  review: "Review",
  copy: "Copy",
};

export const nextStep = (step: StepId): StepId =>
  STEPS[Math.min(STEPS.indexOf(step) + 1, STEPS.length - 1)];

export const previousStep = (step: StepId): StepId => STEPS[Math.max(STEPS.indexOf(step) - 1, 0)];

export interface StepContext {
  form: WizardForm;
  /** Copying the rest of an offload: it has its roll already. */
  rest: boolean;
  preview?: PlanPreview;
  /** The preview shown is for values that have changed since. */
  checking: boolean;
  /** Too many files to preview before they are registered. */
  big: boolean;
  excluded: number;
  jobs: Array<{ key: string; settings: JobSettings }>;
  workflows: Workflow[];
}

const jobLabel = (key: string, workflows: Workflow[]) =>
  key === HAND ? "the files placed by hand" : (workflows.find((w) => w.uuid === key)?.label ?? key);

function tooMany(ctx: StepContext): string | null {
  const max = MAX_PATHS.toLocaleString("en-US");
  if (ctx.excluded > MAX_PATHS) return `Too many separate skips (at most ${max}): skip folders.`;
  if (Object.keys(ctx.form.tags).length > MAX_PATHS)
    return `Too many separate tags (at most ${max}): tag folders instead.`;
  return null;
}

/** Every job has files, and there is one (or only skips are left to save). */
function jobsBlock(preview: PlanPreview, ctx: StepContext): string | null {
  const empty = preview.jobs.find((job) => job.file_count === 0);
  if (empty) {
    return `${jobLabel(empty.workflow ?? HAND, ctx.workflows)} takes none of these files: unpick it.`;
  }
  if (preview.jobs.length > 0 || (ctx.rest && preview.ready)) return null;
  return "Nothing to copy yet: pick a path for some files, or a workflow.";
}

function filesBlock(ctx: StepContext): string | null {
  const problem = (ctx.rest ? null : rollProblem(ctx.form)) ?? tooMany(ctx);
  if (problem) return problem;
  if (ctx.preview && !ctx.checking) return jobsBlock(ctx.preview, ctx);
  return ctx.big && !ctx.checking ? null : "Checking the plan…";
}

/** A Full workflow needs a verified copy on the locations, and a machine with Resolve. */
function resolveBlock({ resolve, destinations, verify }: JobSettings, job: string): string | null {
  if (!resolve) return null;
  if (!destinations.includes(LOCATIONS_KEY) || verify === "none")
    return `${job} goes on to Resolve: pick Locations and a verification, or turn "Then run in Resolve" off.`;
  if (!resolve.target) return `No machine can run the Resolve part of ${job}: turn it off for now.`;
  return recorderProblem(resolve);
}

function jobBlock(ctx: StepContext, { key, settings }: StepContext["jobs"][number]) {
  const job = jobLabel(key, ctx.workflows);
  const { destinations } = settings;
  if (destinations.length === 0) return `Choose at least one destination for ${job}.`;
  if (destinations.length > 8) return `At most 8 destinations for ${job}.`;
  const unmounted = destinations.includes(LOCATIONS_KEY) ? unmountedFor(ctx.preview, key) : [];
  if (unmounted.length === 0) return resolveBlock(settings, job);
  return `This workstation has no mount for ${unmounted.join(", ")} (server admin → Workstations). Set it, or pick other destinations or paths for ${job}.`;
}

const destinationsBlock = (ctx: StepContext) =>
  ctx.jobs.map((job) => jobBlock(ctx, job)).find((block) => block !== null) ?? null;

function reviewBlock(ctx: StepContext): string | null {
  const { preview } = ctx;
  if (!preview || ctx.checking) return "Checking the plan…";
  const block = tooMany(ctx) ?? jobsBlock(preview, ctx) ?? destinationsBlock(ctx);
  if (block) return block;
  return preview.ready ? null : "Settle the points marked above first.";
}

export function blockFor(step: StepId, ctx: StepContext): string | null {
  if (step === "files") return filesBlock(ctx);
  if (step === "destinations") return destinationsBlock(ctx);
  return step === "review" ? reviewBlock(ctx) : null;
}
