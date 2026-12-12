import { useRecipes, useResolveProjects } from "@/api/resolveQueries";
import type { AudioSources, JobTargetKind } from "@/api/resolveTypes";
import { Field, Input, Select } from "@/components/ui/Field";
import { useProjectId } from "@/state/project";
import { syncsAudio, type JobForm } from "./jobForm";
import type { TargetOption } from "./sendGate";

export type SetForm = (patch: Partial<JobForm>) => void;

function RecipeField({ form, set }: { form: JobForm; set: SetForm }) {
  const recipes = useRecipes().data ?? [];
  const recipe = recipes.find((r) => r.key === form.recipe);
  const steps = recipe?.steps.map((s) => s.type.replaceAll("_", " ")).join(" → ");
  return (
    <Field label="Recipe" hint={recipe?.description ?? steps}>
      <Select value={form.recipe} onChange={(e) => set({ recipe: e.target.value })}>
        {recipes.map((r) => (
          <option key={r.uuid} value={r.key}>
            {r.label}
          </option>
        ))}
      </Select>
    </Field>
  );
}

function TargetField({
  form,
  set,
  targets,
}: {
  form: JobForm;
  set: SetForm;
  targets: TargetOption[];
}) {
  const chosen = targets.find((t) => t.kind === form.target);
  return (
    <Field label="Run on" hint={chosen?.disabled ?? undefined}>
      <Select
        value={form.target}
        onChange={(e) => set({ target: e.target.value as JobTargetKind })}
      >
        {targets.map((t) => (
          <option key={t.kind} value={t.kind} disabled={t.disabled !== null}>
            {t.disabled ? `${t.label} — unavailable` : t.label}
          </option>
        ))}
      </Select>
    </Field>
  );
}

function ResolveProjectField({ form, set }: { form: JobForm; set: SetForm }) {
  const projects = useResolveProjects(useProjectId()).data ?? [];
  if (projects.length < 2) return null;
  return (
    <Field label="Resolve project">
      <Select value={form.resolveProject} onChange={(e) => set({ resolveProject: e.target.value })}>
        <option value="">Main</option>
        {projects
          .filter((p) => !p.is_main)
          .map((p) => (
            <option key={p.uuid} value={p.key}>
              {p.label}
            </option>
          ))}
      </Select>
    </Field>
  );
}

function AudioFields({ form, set }: { form: JobForm; set: SetForm }) {
  const recipe = (useRecipes().data ?? []).find((r) => r.key === form.recipe);
  if (!syncsAudio(recipe)) return null;
  return (
    <div className="grid grid-cols-2 gap-3">
      <Field label="Sync audio from">
        <Select
          value={form.audioSources}
          onChange={(e) => set({ audioSources: e.target.value as AudioSources | "" })}
        >
          <option value="">Recipe default</option>
          <option value="all">Every recorder that day</option>
          <option value="primary">One primary recorder</option>
        </Select>
      </Field>
      {form.audioSources === "primary" && (
        <Field label="Primary recorder" hint="Its camera label, else its roll name.">
          <Input
            value={form.primaryRecorder}
            onChange={(e) => set({ primaryRecorder: e.target.value })}
          />
        </Field>
      )}
    </div>
  );
}

export function JobFields({
  form,
  set,
  targets,
}: {
  form: JobForm;
  set: SetForm;
  targets: TargetOption[];
}) {
  return (
    <>
      <RecipeField form={form} set={set} />
      <TargetField form={form} set={set} targets={targets} />
      <ResolveProjectField form={form} set={set} />
      <AudioFields form={form} set={set} />
      <Field label="Priority">
        <Select value={form.priority} onChange={(e) => set({ priority: Number(e.target.value) })}>
          <option value={5}>High</option>
          <option value={0}>Normal</option>
          <option value={-5}>Low</option>
        </Select>
      </Field>
    </>
  );
}
