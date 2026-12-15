import { useMemo, useState } from "react";
import {
  useCameras,
  useLauncherProfiles,
  useOffloads,
  useProject,
  useRolls,
  useShootDays,
  useVolumes,
  useWorkstationMounts,
} from "@/api/queries";
import type { Project } from "@/api/types";
import { excludePaths, planItems, profileOverrides, type RowOverrides } from "./planItems";
import {
  buildRegistration,
  defaultRollName,
  destinationChoices,
  destinationProblem,
  folderProblem,
  planValues,
  rollProblem,
  type OffloadSource,
  type WizardForm,
} from "./registration";
import { useOffloadFlow } from "./useOffloadFlow";
import { needsStaging, previewProblem, usePlanPreview } from "./usePlanPreview";
import { detailsBlock, reviewBlock, stepsFor, type StepId } from "./stepFlow";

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

const initialForm = (source: OffloadSource): WizardForm => ({
  layout: "rules",
  asIsFolder: "",
  roll: defaultRollName(source),
  camera: null,
  day: null,
  destinations: [],
  folders: [],
});

function blockFor(
  step: StepId,
  form: WizardForm,
  ctx: { preview: ReturnType<typeof usePlanPreview>; excluded: number; overrides: number },
) {
  const preview = ctx.preview.data;
  if (step === "mode") return form.layout === "as_is" ? folderProblem(form.asIsFolder) : null;
  if (step === "destinations") return destinationProblem(form);
  if (ctx.preview.isError) return previewProblem(ctx.preview.error);
  if (step === "details") return rollProblem(form) ?? detailsBlock(preview);
  if (step === "review") return reviewBlock(preview, ctx.excluded, ctx.overrides);
  return null;
}

export function useWizard(projectId: string, source: OffloadSource, step: StepId) {
  const project = useProject(projectId).data;
  const flow = useOffloadFlow(projectId, source.path);
  const [form, setForm] = useState<WizardForm>(() => initialForm(source));
  const [excluded, setExcluded] = useState<ReadonlySet<string>>(new Set<string>());
  const set = (f: Partial<WizardForm>) => setForm((prev) => ({ ...prev, ...f }));
  const { scan, files, staged } = flow.state;
  const items = useMemo(() => planItems(files ?? []), [files]);
  const exclude = useMemo(() => excludePaths(items, excluded), [items, excluded]);
  const [chosen, setChosen] = useState<RowOverrides>({});
  const overrides = useMemo(
    () => profileOverrides(items, chosen, excluded),
    [items, chosen, excluded],
  );
  const values = useMemo(() => planValues(form, exclude, overrides), [form, exclude, overrides]);
  const big = needsStaging(scan);
  const preview = usePlanPreview({
    project: projectId,
    scan,
    files,
    staged,
    values,
    enabled: step === "details" || step === "review",
  });
  const { choices, nasHint } = useChoices(project, source, form.folders);
  const roll = useRollState(projectId, form.roll);
  /** The POST /offloads body; `withExcluded` replaces the deselected rows (e.g. plus existing). */
  const registration = (withExcluded?: ReadonlySet<string>) =>
    project &&
    buildRegistration({
      project,
      source,
      form,
      choices,
      reoffload: roll.reoffload,
      exclude: withExcluded ? excludePaths(items, withExcluded) : exclude,
      profileOverrides: withExcluded ? profileOverrides(items, chosen, withExcluded) : overrides,
    });
  return {
    project,
    cameras: useCameras(projectId).data ?? [],
    days: useShootDays(projectId).data ?? [],
    flow,
    form,
    set,
    items,
    excluded,
    setExcluded,
    chosen,
    setChosen,
    profiles: useLauncherProfiles(projectId).data ?? [],
    preview,
    steps: stepsFor(form.layout, big),
    big,
    choices,
    nasHint,
    existing: roll.existing,
    registration,
    block: blockFor(step, form, {
      preview,
      excluded: exclude.length,
      overrides: Object.keys(overrides).length,
    }),
  };
}

export type Wizard = ReturnType<typeof useWizard>;
