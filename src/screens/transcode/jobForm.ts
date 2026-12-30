import type { AudioSources, JobTargetKind, ResolveJobSend, StepType } from "@/api/resolveTypes";
import type { Clip, Uuid, Workflow } from "@/api/types";
import type { ResolveOptions } from "../../../shared/copyd";
import type { TargetOption } from "./sendGate";

// The "Send to Resolve" form: its state, what it sends and why it can't be sent yet.

export type Scope = "selection" | "rolls";
export type AudioFrom = "selection" | "same_day" | "same_roll";

/** What can be run on its own, without a workflow. */
export type HandStep = Exclude<StepType, "open_project">;

/** How jobs are sent, whatever they run: also asked when a Full workflow is copied. */
export interface SendChoices {
  /** Empty: the first available target / the project's main Resolve project. */
  target: JobTargetKind | "";
  resolveProject: string;
  /** Empty: the workflow's own choice, or every recorder. */
  audioSources: AudioSources | "";
  primaryRecorder: string;
}

export interface JobForm extends SendChoices {
  /** A workflow's uuid or a single step; empty: nothing picked yet. */
  run: string;
  scope: Scope;
  rolls: Uuid[];
  // A render by hand
  preset: string;
  path: string;
  outputTag: string;
  linkAsProxy: boolean;
  // An audio sync by hand
  audioTag: string;
  audioFrom: AudioFrom;
}

export const EMPTY_CHOICES: SendChoices = {
  target: "",
  resolveProject: "",
  audioSources: "",
  primaryRecorder: "",
};

export const emptyForm = (scope: Scope): JobForm => ({
  ...EMPTY_CHOICES,
  run: "",
  scope,
  rolls: [],
  preset: "",
  path: "",
  outputTag: "",
  linkAsProxy: false,
  audioTag: "",
  audioFrom: "selection",
});

export const HAND_STEPS: Record<HandStep, string> = {
  render: "Render",
  import: "Import",
  sync_audio: "Sync audio",
  build_timeline: "Build timeline",
};

// The server only takes clips that are secured, or partial with every essence file copied.
export const renderable = (c: Clip) => c.status === "secured" || c.status === "partial";

/** Workflows with Resolve steps. */
export const forResolve = (workflows: Workflow[]) =>
  workflows.filter((w) => w.kind === "resolve" || w.kind === "full");

export const hasSync = (workflow: Workflow | undefined) =>
  workflow?.steps.some((s) => s.type === "sync_audio") ?? false;

export const syncsAudio = (form: JobForm, workflows: Workflow[]) =>
  form.run === "sync_audio" || hasSync(workflows.find((w) => w.uuid === form.run));

/** The step picked by hand with its settings, or null for a workflow. */
function handSteps(form: JobForm): ResolveJobSend["steps"] | null {
  if (!(form.run in HAND_STEPS)) return null;
  if (form.run === "render") {
    const { preset, path, outputTag, linkAsProxy } = form;
    const output = { path_template: path, asset_type: outputTag, link_as_proxy: linkAsProxy };
    return [{ type: "render", preset, ...output }];
  }
  if (form.run === "sync_audio") {
    const match = { asset_type: form.audioTag };
    return [{ type: "sync_audio", match, audio_from: form.audioFrom }];
  }
  return [{ type: form.run as HandStep }];
}

function audio(form: SendChoices, sync: boolean) {
  if (!sync || !form.audioSources) return { audio_sources: null, primary_recorder: null };
  const primary = form.audioSources === "primary" ? form.primaryRecorder.trim() : null;
  return { audio_sources: form.audioSources, primary_recorder: primary };
}

export const sendOptions = (form: SendChoices, sync: boolean): ResolveOptions => ({
  target: { kind: form.target || "workstation" },
  resolve_project: form.resolveProject || null,
  ...audio(form, sync),
});

export function body(form: JobForm, project: Uuid, clips: Uuid[], sync: boolean): ResolveJobSend {
  const steps = handSteps(form);
  return {
    project,
    workflow: steps ? null : form.run,
    ...(steps && { steps }),
    clips: form.scope === "selection" ? clips : [],
    rolls: form.scope === "rolls" ? form.rolls : [],
    ...sendOptions(form, sync),
  };
}

function stepProblem(form: JobForm): string | null {
  if (!form.run) return "Choose what to run.";
  if (form.run === "render" && !(form.preset && form.path && form.outputTag)) {
    return "Choose the render's preset, path and asset type.";
  }
  return form.run === "sync_audio" && !form.audioTag ? "Choose the audio's asset type." : null;
}

/** Why the audio choice isn't complete, or null. */
export const recorderProblem = (form: SendChoices) =>
  form.audioSources === "primary" && !form.primaryRecorder.trim()
    ? "Name the primary recorder."
    : null;

/** Why the form can't be sent, or null. */
export function blockedReason(form: JobForm, targets: TargetOption[], count: number) {
  const target = targets.find((t) => t.kind === form.target);
  const problem = stepProblem(form);
  if (problem) return problem;
  if (!target) return "No target can run this job.";
  if (target.disabled) return target.disabled;
  if (count === 0) return form.scope === "rolls" ? "Choose rolls." : "Choose secured clips.";
  return recorderProblem(form);
}
