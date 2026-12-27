import { useResolveProjects } from "@/api/resolveQueries";
import type { AudioSources, JobTargetKind } from "@/api/resolveTypes";
import { Field, Input, Select } from "@/components/ui/Field";
import type { Workflow } from "@/api/types";
import { useProjectId } from "@/state/project";
import { HAND_STEPS, syncsAudio, type JobForm, type SendChoices } from "./jobForm";
import type { TargetOption } from "./sendGate";
import { RenderFields, SyncFields } from "./StepFields";

export type SetForm = (patch: Partial<JobForm>) => void;

interface FieldsProps {
  form: JobForm;
  set: SetForm;
  /** The project's workflows with Resolve steps. */
  workflows: Workflow[];
}

function RunField({ form, set, workflows }: FieldsProps) {
  const workflow = workflows.find((w) => w.uuid === form.run);
  const steps = workflow?.steps.map((s) => s.type.replaceAll("_", " ")).join(" → ");
  return (
    <Field label="Run" hint={steps}>
      <Select value={form.run} onChange={(e) => set({ run: e.target.value })}>
        <option value="">Choose…</option>
        <optgroup label="By hand">
          {Object.entries(HAND_STEPS).map(([type, label]) => (
            <option key={type} value={type}>
              {label}
            </option>
          ))}
        </optgroup>
        {workflows.length > 0 && (
          <optgroup label="Workflows">
            {workflows.map((w) => (
              <option key={w.uuid} value={w.uuid}>
                {w.label}
              </option>
            ))}
          </optgroup>
        )}
      </Select>
    </Field>
  );
}

interface SendProps {
  form: SendChoices;
  set: (patch: Partial<SendChoices>) => void;
  targets: TargetOption[];
  /** Whether what runs syncs audio. */
  sync: boolean;
}

function TargetField({ form, set, targets }: SendProps) {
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

function ResolveProjectField({ form, set }: SendProps) {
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

function AudioFields({ form, set, sync }: SendProps) {
  if (!sync) return null;
  return (
    <div className="grid grid-cols-2 gap-3">
      <Field label="Sync audio from">
        <Select
          value={form.audioSources}
          onChange={(e) => set({ audioSources: e.target.value as AudioSources | "" })}
        >
          <option value="">Default</option>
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

/** Where it runs, in which Resolve project and with which audio. */
export function SendFields(props: SendProps) {
  return (
    <>
      <TargetField {...props} />
      <ResolveProjectField {...props} />
      <AudioFields {...props} />
    </>
  );
}

export function JobFields({ targets, ...props }: FieldsProps & { targets: TargetOption[] }) {
  const { form, set, workflows } = props;
  return (
    <>
      <RunField {...props} />
      {form.run === "render" && <RenderFields form={form} set={set} />}
      {form.run === "sync_audio" && <SyncFields form={form} set={set} />}
      <SendFields form={form} set={set} targets={targets} sync={syncsAudio(form, workflows)} />
    </>
  );
}
