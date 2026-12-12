import type { AudioSources, JobRecipe, JobTargetKind, ResolveJobSend } from "@/api/resolveTypes";
import type { Clip, Uuid } from "@/api/types";
import type { TargetOption } from "./sendGate";

// The "Send to Resolve" form: its state, what it sends and why it can't be sent yet.

export type Scope = "selection" | "rolls";

export interface JobForm {
  /** Empty: the first recipe / first available target / the project's main Resolve project. */
  recipe: string;
  target: JobTargetKind | "";
  resolveProject: string;
  scope: Scope;
  rolls: Uuid[];
  priority: number;
  /** Empty: the recipe's default. */
  audioSources: AudioSources | "";
  primaryRecorder: string;
}

export const emptyForm = (scope: Scope): JobForm => ({
  recipe: "",
  target: "",
  resolveProject: "",
  scope,
  rolls: [],
  priority: 0,
  audioSources: "",
  primaryRecorder: "",
});

// The server only takes clips that are secured, or partial with every essence file copied.
export const renderable = (c: Clip) => c.status === "secured" || c.status === "partial";

export const syncsAudio = (recipe: JobRecipe | undefined) =>
  recipe?.steps.some((s) => s.type === "sync_audio") ?? false;

/** The form with its defaults filled in. */
export function resolved(form: JobForm, recipes: JobRecipe[], targets: TargetOption[]): JobForm {
  return {
    ...form,
    recipe: form.recipe || (recipes[0]?.key ?? ""),
    target: form.target || (targets.find((t) => !t.disabled)?.kind ?? ""),
  };
}

function audio(form: JobForm, sync: boolean) {
  if (!sync || !form.audioSources) return { audio_sources: null, primary_recorder: null };
  const primary = form.audioSources === "primary" ? form.primaryRecorder.trim() : null;
  return { audio_sources: form.audioSources, primary_recorder: primary };
}

export function body(form: JobForm, project: Uuid, clips: Uuid[], sync: boolean): ResolveJobSend {
  return {
    project,
    recipe: form.recipe,
    clips: form.scope === "selection" ? clips : [],
    rolls: form.scope === "rolls" ? form.rolls : [],
    target: { kind: form.target || "workstation" },
    resolve_project: form.resolveProject || null,
    ...audio(form, sync),
    priority: form.priority,
  };
}

/** Why the form can't be sent, or null. */
export function blockedReason(form: JobForm, targets: TargetOption[], count: number) {
  if (!form.recipe) return "Choose a recipe.";
  const target = targets.find((t) => t.kind === form.target);
  if (!target) return "No target can run this job.";
  if (target.disabled) return target.disabled;
  if (count === 0) return form.scope === "rolls" ? "Choose rolls." : "Choose secured clips.";
  if (form.audioSources === "primary" && !form.primaryRecorder.trim()) {
    return "Name the primary recorder.";
  }
  return null;
}
