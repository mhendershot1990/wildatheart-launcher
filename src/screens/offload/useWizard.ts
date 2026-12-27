import { useMemo, useState } from "react";
import { useOffloads, useProject, useRolls, useVolumes, useWorkstationMounts } from "@/api/queries";
import type { Project } from "@/api/types";
import type { ManifestFile } from "../../../shared/copyd";
import { destinationChoices } from "./destinations";
import { ancestors, excludePaths, planItems } from "./planItems";
import {
  buildRegistration,
  initialForm,
  jobKeys,
  planValues,
  settingsFor,
  type OffloadSource,
  type WizardForm,
} from "./registration";
import { useSetup } from "./setup";
import { blockFor, type StepId } from "./stepFlow";
import { useOffloadFlow } from "./useOffloadFlow";
import { isBig, previewProblem, usePlanPreview, useWaitingPaths } from "./usePlanPreview";

// The offload wizard's state: the form, the scan and its file list, the server's plan preview
// for the current values, and what keeps each step from continuing.

function useChoices(project: Project | undefined, source: OffloadSource, folders: string[]) {
  const mounts = useWorkstationMounts();
  const volumes = useVolumes().data ?? [];
  if (!project) return { choices: [], nasHint: null };
  const list = mounts.data ?? [];
  const choices = destinationChoices({ project, source, mounts: list, volumes, folders });
  const nasHint = choices.some((c) => c.kind === "nas")
    ? null
    : mounts.isError
      ? "NAS unavailable: set this workstation's ID in Settings → Server."
      : `NAS unavailable: no mount for storage root "${project.storage_root_key}" on this workstation (server admin → Workstations).`;
  return { choices, nasHint };
}

function useRollState(projectId: string, roll: string) {
  const rolls = useRolls(projectId).data ?? [];
  const offloads = useOffloads(projectId).data ?? [];
  const name = roll.trim();
  // The server wants reoffload=true only when the roll already has a completed offload.
  const reoffload = offloads.some((o) => o.roll_name === name && o.status === "completed");
  const exists = rolls.some((r) => r.name === name);
  return {
    reoffload,
    existing: reoffload ? ("secured" as const) : exists ? ("exists" as const) : null,
  };
}

/** The scanned files as rows; only the waiting ones when copying the rest of an offload. */
function useItems(projectId: string, source: OffloadSource, files: ManifestFile[] | undefined) {
  const waiting = useWaitingPaths(projectId, source.offload);
  const paths = waiting.data;
  const items = useMemo(() => {
    if (!source.offload) return planItems(files ?? []);
    const waits = (f: ManifestFile) => [f.path, ...ancestors(f.path)].some((p) => paths?.has(p));
    return planItems((files ?? []).filter(waits));
  }, [files, source.offload, paths]);
  return { items, error: waiting.error };
}

function usePreview(input: Parameters<typeof usePlanPreview>[0]) {
  const query = usePlanPreview(input);
  return {
    data: query.data,
    checking: query.isPlaceholderData || (query.isFetching && !query.data),
    error: query.isError ? previewProblem(query.error) : null,
  };
}

/** The server's preview for the current values, with what it was made from. */
function usePlan(projectId: string, source: OffloadSource, form: WizardForm, shown: boolean) {
  const flow = useOffloadFlow(projectId, source);
  const { scan, files, staged } = flow.state;
  const { items, error } = useItems(projectId, source, files);
  const exclude = useMemo(() => excludePaths(items, form.skipped), [items, form.skipped]);
  const values = useMemo(() => planValues(form, exclude, source), [form, exclude, source]);
  const preview = usePreview({
    project: projectId,
    scan,
    files,
    offload: source.offload?.uuid ?? staged?.uuid,
    values,
    enabled: shown && scan !== undefined,
  });
  const big = !source.offload && isBig(scan);
  const problem = error ? previewProblem(error) : preview.error;
  return { flow, items, exclude, preview, big, registersNext: big && !staged, problem };
}

export function useWizard(projectId: string, source: OffloadSource, step: StepId) {
  const project = useProject(projectId).data;
  const setup = useSetup(projectId);
  const [form, setForm] = useState<WizardForm>(() => initialForm(source));
  const set = (f: Partial<WizardForm>) => setForm((prev) => ({ ...prev, ...f }));
  const plan = usePlan(projectId, source, form, step !== "source" && step !== "copy");
  const { flow, items, big, registersNext, problem } = plan;
  const { choices, nasHint } = useChoices(project, source, form.folders);
  const roll = useRollState(projectId, form.roll);
  const jobs = jobKeys(form, plan.preview.data).map((key) => ({
    key,
    settings: settingsFor(form, key, setup.workflows, choices),
  }));
  /** The POST /offloads body; `skipped` replaces the skipped rows (e.g. plus existing). */
  const registration = (skipped = form.skipped) =>
    project &&
    buildRegistration({
      project,
      source,
      form,
      choices,
      jobs,
      reoffload: roll.reoffload,
      exclude: excludePaths(items, skipped),
    });
  const { data: preview, checking } = plan.preview;
  const context = { form, rest: source.offload !== undefined, preview, checking, big, jobs };
  const block = blockFor(step, {
    ...context,
    excluded: plan.exclude.length,
    workflows: setup.workflows,
  });
  const needsPlan = step === "files" || step === "review";
  return {
    ...context,
    project,
    setup,
    flow,
    set,
    items,
    choices,
    nasHint,
    existing: roll.existing,
    registration,
    /** Files must be registered before they can be previewed. */
    registersNext,
    problem,
    block: needsPlan ? (problem ?? block) : block,
  };
}

export type Wizard = ReturnType<typeof useWizard>;
