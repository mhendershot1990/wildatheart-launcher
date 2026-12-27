import { Field, Input } from "@/components/ui/Field";
import { useProjectId } from "@/state/project";
import { Pick, uuidOptions } from "./Pick";
import { AddCamera, AddShootDay } from "./QuickAdd";
import { rollProblem } from "./registration";
import { dayName } from "./setup";
import type { Wizard } from "./useWizard";

// Roll, camera and shoot day of the whole offload. A tag can set another one for its files.

const EXISTING = {
  secured: "This roll was offloaded before: this will be a re-offload.",
  exists: "This roll already exists in the project: the files are added to it.",
};

export function OffloadDetails({ w }: { w: Wizard }) {
  const project = useProjectId();
  const { form, set, setup } = w;
  const hint = rollProblem(form) ?? (w.existing ? EXISTING[w.existing] : undefined);
  return (
    <div className="grid grid-cols-3 gap-3">
      <Field label="Roll name" hint={hint}>
        <Input
          className="h-7 font-mono text-xs"
          value={form.roll}
          onChange={(e) => set({ roll: e.target.value })}
        />
      </Field>
      <div className="flex flex-col gap-1.5">
        <span className="text-xs font-medium text-muted">Camera</span>
        <Pick
          label="Camera"
          value={form.camera}
          empty="None"
          options={uuidOptions(setup.cameras, (c) => c.label)}
          onChange={(v) => set({ camera: v || null })}
        />
        <AddCamera project={project} onAdded={(camera) => set({ camera })} />
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-xs font-medium text-muted">Shoot day</span>
        <Pick
          label="Shoot day"
          value={form.day}
          empty="None"
          options={uuidOptions(setup.days, dayName)}
          onChange={(v) => set({ day: v || null })}
        />
        <AddShootDay project={project} days={setup.days} onAdded={(day) => set({ day })} />
      </div>
    </div>
  );
}
