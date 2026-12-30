import { useMemo, useState } from "react";
import { useOffloads, useProject, useRolls, useVolumes } from "@/api/queries";
import { useThisMac } from "@/api/thisMac";
import type { ManifestFile } from "../../../shared/copyd";
import { destinationChoices, type DestinationChoice } from "./destinations";
import { ancestors, excludePaths, planItems } from "./planItems";
import {
  buildRegistration,
  initialForm,
  jobKeys,
  planValues,
  settingsFor,
  type JobSettings,
  type OffloadSource,
  type WizardForm,
} from "./registration";
import type { SendChoices } from "../transcode/jobForm";
import { useTargets } from "../transcode/sendGate";
import { fileLookup } from "./planFiles";
import { useSetup, type Setup } from "./setup";
import { blockFor, type StepContext, type StepId } from "./stepFlow";
import { useOffloadFlow } from "./useOffloadFlow";
import { isBig, previewProblem, usePlanPreview, useWaitingPaths } from "./usePlanPreview";

// The offload wizard's state: the form, the scan and its file list, the server's plan preview
// for the current values, and what keeps each step from continuing.

function useChoices(source: OffloadSource, folders: string[]) {
  const mac = useThisMac();
  const volumes = useVolumes().data ?? [];
  const locationsHint = mac.isError
    ? "Locations unavailable: this Mac isn't set up on the server. See Settings → This Mac."
    : null;
  return {
    choices: destinationChoices({ source, mounts: mac.data?.mounts, volumes, folders }),
    locationsHint,
  };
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

/** Each copy job with its settings; the first machine that can run Resolve is picked. */
function useJobs(form: WizardForm, keys: string[], setup: Setup, choices: DestinationChoice[]) {
  const target = useTargets().find((t) => t.disabled === null)?.kind;
  return keys.map((key): { key: string; settings: JobSettings } => {
    const settings = settingsFor(form, key, setup.workflows, choices);
    const { resolve } = settings;
    const filled: SendChoices | null = resolve && {
      ...resolve,
      target: resolve.target || (target ?? ""),
    };
    return { key, settings: { ...settings, resolve: filled } };
  });
}

export function useWizard(projectId: string, source: OffloadSource, step: StepId) {
  const project = useProject(projectId).data;
  const setup = useSetup(projectId);
  const [form, setForm] = useState<WizardForm>(() => initialForm(source));
  const set = (f: Partial<WizardForm>) => setForm((prev) => ({ ...prev, ...f }));
  const plan = usePlan(projectId, source, form, step !== "copy");
  const { flow, items, big, registersNext, problem } = plan;
  const { choices, locationsHint } = useChoices(source, form.folders);
  const roll = useRollState(projectId, form.roll);
  const jobs = useJobs(form, jobKeys(form, plan.preview.data), setup, choices);
  /** The POST /offloads body; `skipped` replaces the skipped rows (e.g. plus existing). */
  const registration = (skipped = form.skipped) =>
    project &&
    buildRegistration({
      project,
      source,
      form,
      choices,
      workflows: setup.workflows,
      jobs,
      reoffload: roll.reoffload,
      exclude: excludePaths(items, skipped),
    });
  const { data: preview, checking } = plan.preview;
  const { scan } = flow.state;
  const context: StepContext = {
    form,
    rest: source.offload !== undefined,
    scanned: scan !== undefined,
    nested: Boolean(scan?.nested?.sameName) && !source.offload && !form.keepOuter,
    preview,
    checking,
    big,
    jobs,
    excluded: plan.exclude.length,
    workflows: setup.workflows,
    typeLabel: setup.typeLabel,
  };
  /** Copies the folder inside instead; tags and skips were for the outer one's paths. */
  const copyInner = async () => {
    if (await flow.scanInner()) set({ tags: {}, skipped: new Set<string>() });
  };
  /** What the server makes of a file or folder. */
  const lookup = useMemo(() => fileLookup(preview?.files ?? []), [preview]);
  return {
    context,
    form,
    rest: context.rest,
    preview,
    checking,
    big,
    jobs,
    lookup,
    copyInner,
    project,
    setup,
    flow,
    set,
    items,
    choices,
    locationsHint,
    existing: roll.existing,
    registration,
    /** Files must be registered before they can be previewed. */
    registersNext,
    problem,
    block: step === "copy" ? null : (problem ?? blockFor(step, context)),
  };
}

export type Wizard = ReturnType<typeof useWizard>;
