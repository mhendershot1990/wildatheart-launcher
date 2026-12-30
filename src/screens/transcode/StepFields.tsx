import { useAssetTypes, usePathTemplates } from "@/api/queries";
import { usePresets } from "@/api/resolveQueries";
import { Field, Select, Toggle } from "@/components/ui/Field";
import { useProjectId } from "@/state/project";
import type { AudioFrom, JobForm } from "./jobForm";

// The settings of a single step run by hand.

type SetForm = (patch: Partial<JobForm>) => void;

function Choice(props: {
  label: string;
  hint?: string;
  value: string;
  onChange: (value: string) => void;
  options: Array<{ key: string; label: string }> | undefined;
}) {
  return (
    <Field label={props.label} hint={props.hint}>
      <Select value={props.value} onChange={(e) => props.onChange(e.target.value)}>
        <option value="">Choose…</option>
        {(props.options ?? []).map((o) => (
          <option key={o.key} value={o.key}>
            {o.label}
          </option>
        ))}
      </Select>
    </Field>
  );
}

export function RenderFields({ form, set }: { form: JobForm; set: SetForm }) {
  const presets = usePresets().data;
  const paths = usePathTemplates(useProjectId(), "render").data;
  const types = useAssetTypes().data;
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-3 gap-3">
        <Choice
          label="Render preset"
          value={form.preset}
          options={presets}
          onChange={(preset) => set({ preset })}
        />
        <Choice label="Path" value={form.path} options={paths} onChange={(path) => set({ path })} />
        <Choice
          label="Asset type of the result"
          value={form.outputTag}
          options={types}
          onChange={(outputTag) => set({ outputTag })}
        />
      </div>
      <Toggle
        label="Link as proxy in Resolve"
        checked={form.linkAsProxy}
        onChange={(linkAsProxy) => set({ linkAsProxy })}
      />
    </div>
  );
}

export function SyncFields({ form, set }: { form: JobForm; set: SetForm }) {
  const types = useAssetTypes().data;
  return (
    <div className="grid grid-cols-2 gap-3">
      <Choice
        label="Audio asset type"
        value={form.audioTag}
        options={types}
        onChange={(audioTag) => set({ audioTag })}
      />
      <Field label="Take the audio from">
        <Select
          value={form.audioFrom}
          onChange={(e) => set({ audioFrom: e.target.value as AudioFrom })}
        >
          <option value="selection">The clips picked below</option>
          <option value="same_day">The same shoot day</option>
          <option value="same_roll">The same roll</option>
        </Select>
      </Field>
    </div>
  );
}
