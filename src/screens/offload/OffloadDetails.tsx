import { useState, type ReactNode } from "react";
import { Field, Input } from "@/components/ui/Field";
import { useProjectId } from "@/state/project";
import { Pick, uuidOptions, type Option } from "./Pick";
import { onForm } from "./Problems";
import { AddCamera, AddShootDay } from "./QuickAdd";
import { rollProblem } from "./registration";
import { dayName } from "./setup";
import type { Wizard } from "./useWizard";

// Roll, camera and shoot day of the whole offload. A tag can set another one for its files.

const EXISTING = {
  secured: "This roll was offloaded before: this will be a re-offload.",
  exists: "This roll already exists in the project: the files are added to it.",
};

const NEW = "new";

/** A dropdown whose last choice opens a box to add another one. */
function PickOrAdd(props: {
  label: string;
  value: string | null;
  options: Option[];
  needed: boolean;
  onChange: (value: string | null) => void;
  add: (onAdded: (uuid: string) => void) => ReactNode;
}) {
  const { label, needed, onChange } = props;
  const [adding, setAdding] = useState(false);
  const pick = (value: string) => {
    setAdding(value === NEW);
    if (value !== NEW) onChange(value || null);
  };
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-medium text-muted">{label}</span>
      <Pick
        label={label}
        value={adding ? NEW : props.value}
        empty="None"
        options={[...props.options, { value: NEW, label: `New ${label.toLowerCase()}…` }]}
        onChange={pick}
      />
      {adding && props.add((uuid) => (setAdding(false), onChange(uuid)))}
      {needed && !adding && <span className="text-[11px] text-warn">The path needs this.</span>}
    </div>
  );
}

export function OffloadDetails({ w }: { w: Wizard }) {
  const project = useProjectId();
  const { form, set, setup, preview } = w;
  const hint = rollProblem(form) ?? (w.existing ? EXISTING[w.existing] : undefined);
  const needed = (source: string) =>
    Boolean(preview?.missing_variables.some((v) => v.source === source && onForm(w, v)));
  return (
    <div className="grid grid-cols-3 gap-3">
      <Field label="Roll name" hint={hint}>
        <Input
          className="h-7 font-mono text-xs"
          value={form.roll}
          onChange={(e) => set({ roll: e.target.value })}
        />
      </Field>
      <PickOrAdd
        label="Camera"
        value={form.camera}
        options={uuidOptions(setup.cameras, (c) => c.label)}
        needed={needed("camera")}
        onChange={(camera) => set({ camera })}
        add={(onAdded) => <AddCamera project={project} onAdded={onAdded} />}
      />
      <PickOrAdd
        label="Shoot day"
        value={form.day}
        options={uuidOptions(setup.days, dayName)}
        needed={needed("shoot_day")}
        onChange={(day) => set({ day })}
        add={(onAdded) => <AddShootDay project={project} days={setup.days} onAdded={onAdded} />}
      />
    </div>
  );
}
