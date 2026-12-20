import type { Camera, MissingVariable, PlanPreview, ShootDay } from "@/api/types";
import { Field, Input, Select } from "@/components/ui/Field";
import { ProjectFieldRow } from "./ProjectFieldRow";
import { AddCamera, AddShootDay } from "./QuickAdd";
import { rollProblem, type WizardForm } from "./registration";

// Camera card, after the scan: the roll name (pre-filled from the card) and exactly the values
// the project's folder rules are missing for this card. A field stays once it's been asked for.

export interface DetailsStepProps {
  form: WizardForm;
  set: (f: Partial<WizardForm>) => void;
  preview?: PlanPreview;
  cameras: Camera[];
  days: ShootDay[];
  project: string;
  /** The roll is already in the project: "secured" when it has a completed offload. */
  existing: "exists" | "secured" | null;
}

const missingFrom = (preview: PlanPreview | undefined, source: MissingVariable["source"]) =>
  (preview?.missing_variables ?? []).filter((m) => m.source === source);

function CameraField({ form, set, cameras, project }: DetailsStepProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <Field label="Camera">
        <Select value={form.camera ?? ""} onChange={(e) => set({ camera: e.target.value || null })}>
          <option value="">Choose…</option>
          {cameras.map((c) => (
            <option key={c.uuid} value={c.uuid}>
              {c.label} {c.model ? `— ${c.model}` : ""}
            </option>
          ))}
        </Select>
      </Field>
      <AddCamera project={project} onAdded={(camera) => set({ camera })} />
    </div>
  );
}

function DayField({
  form,
  set,
  days,
  project,
  needsDate,
}: DetailsStepProps & { needsDate: boolean }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Field label={needsDate ? "Shoot day (with a date)" : "Shoot day"}>
        <Select value={form.day ?? ""} onChange={(e) => set({ day: e.target.value || null })}>
          <option value="">Choose…</option>
          {days.map((d) => (
            <option key={d.uuid} value={d.uuid}>
              Day {d.day_number}
              {d.label ? ` · ${d.label}` : ""}
              {d.date ? ` · ${d.date}` : ""}
            </option>
          ))}
        </Select>
      </Field>
      <AddShootDay project={project} days={days} onAdded={(day) => set({ day })} />
    </div>
  );
}

function RollField({ form, set, existing }: DetailsStepProps) {
  const problem = rollProblem(form);
  return (
    <Field label="Roll name" hint={problem ?? "From the card or folder name; change it if needed."}>
      <Input
        className="font-mono"
        value={form.roll}
        onChange={(e) => set({ roll: e.target.value })}
      />
      {existing && (
        <span className="rounded-md bg-warn/10 px-2.5 py-1.5 text-[11px] text-warn">
          {existing === "secured"
            ? `Roll ${form.roll} is already secured. Continuing registers a re-offload.`
            : `Roll ${form.roll} already exists in this project; this adds another offload to it.`}
        </span>
      )}
    </Field>
  );
}

function OtherRows({ vars }: { vars: MissingVariable[] }) {
  if (vars.length === 0) return null;
  return (
    <p className="rounded-md bg-err/10 px-2.5 py-1.5 text-[11px] text-err">
      The project's folder rules use {vars.map((v) => `{${v.name}}`).join(", ")}, which nothing
      fills in. An admin must fix the path profile ({vars.flatMap((v) => v.profiles).join(", ")}),
      or copy this source As-is.
    </p>
  );
}

export function DetailsStep(props: DetailsStepProps) {
  const { form, preview } = props;
  const dayVars = missingFrom(preview, "shoot_day");
  const showCamera = form.camera !== null || missingFrom(preview, "camera").length > 0;
  const showDay = form.day !== null || dayVars.length > 0;
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-3 gap-4">
        <RollField {...props} />
        {showCamera && <CameraField {...props} />}
        {showDay && <DayField {...props} needsDate={dayVars.some((v) => v.name === "day_date")} />}
      </div>
      {missingFrom(preview, "project_field").map((v) => (
        <ProjectFieldRow key={v.name} variable={v} />
      ))}
      <OtherRows vars={missingFrom(preview, "other")} />
      {preview && preview.missing_variables.length === 0 && (
        <p className="text-[11px] text-ok">
          Everything the project's folder rules need is filled in.
        </p>
      )}
    </div>
  );
}
