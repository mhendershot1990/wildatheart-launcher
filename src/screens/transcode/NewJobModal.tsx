import { useState } from "react";
import { useLookups } from "@/api/lookups";
import { useCreateProxyJob } from "@/api/mutations";
import { useClips, usePresets, useRolls } from "@/api/queries";
import type { Clip, ProxyPreset, Uuid } from "@/api/types";
import { Button } from "@/components/ui/Button";
import { Field, Select, Toggle } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { useProjectId } from "@/state/project";
import { ClipPicker } from "./ClipPicker";

type Scope = "selection" | "rolls" | "missing";

// The server only accepts clips that are secured, or partial with every essence file copied.
const renderable = (c: Clip) => c.status === "secured" || c.status === "partial";
const NO_CLIPS: Clip[] = [];

function pickClips(
  clips: Clip[],
  scope: Scope,
  opts: { selection: ReadonlySet<Uuid>; rolls: Uuid[]; preset: Uuid },
) {
  if (scope === "selection") return [...opts.selection];
  const ok = clips.filter(renderable);
  if (scope === "rolls")
    return ok.filter((c) => opts.rolls.includes(c.roll_uuid)).map((c) => c.uuid);
  return ok
    .filter((c) => !(c.proxies ?? []).some((p) => p.preset === opts.preset))
    .map((c) => c.uuid);
}

function RollPicker({ value, onChange }: { value: Uuid[]; onChange: (v: Uuid[]) => void }) {
  const rolls = useRolls(useProjectId()).data ?? [];
  const toggle = (uuid: Uuid) =>
    onChange(value.includes(uuid) ? value.filter((r) => r !== uuid) : [...value, uuid]);
  return (
    <div className="grid grid-cols-3 gap-2">
      {rolls.map((r) => (
        <label
          key={r.uuid}
          className="flex items-center gap-2 rounded-md border border-line px-2.5 py-1.5 text-xs"
        >
          <input
            type="checkbox"
            checked={value.includes(r.uuid)}
            onChange={() => toggle(r.uuid)}
            className="accent-accent"
          />
          <span className="font-mono">{r.name}</span>
        </label>
      ))}
    </div>
  );
}

interface JobForm {
  preset: Uuid;
  scope: Scope;
  rolls: Uuid[];
  priority: number;
  rerender: boolean;
}

function defaultPreset(presets: ProxyPreset[]): Uuid {
  return (presets.find((p) => p.is_default) ?? presets[0])?.uuid ?? "";
}

type SetForm = (f: Partial<JobForm>) => void;

interface Picked {
  clips: Clip[];
  selected: ReadonlySet<Uuid>;
  onChange: (next: Set<Uuid>) => void;
}

function ScopeFields({ form, set, picked }: { form: JobForm; set: SetForm; picked: Picked }) {
  const lookups = useLookups(useProjectId());
  return (
    <>
      <Field label="Clips">
        <Select value={form.scope} onChange={(e) => set({ scope: e.target.value as Scope })}>
          <option value="selection">Choose clips ({picked.selected.size} selected)</option>
          <option value="missing">Every secured clip without this proxy</option>
          <option value="rolls">Pick rolls…</option>
        </Select>
      </Field>
      {form.scope === "selection" && (
        <ClipPicker
          clips={picked.clips}
          lookups={lookups}
          selected={picked.selected}
          onChange={picked.onChange}
        />
      )}
      {form.scope === "rolls" && (
        <RollPicker value={form.rolls} onChange={(rolls) => set({ rolls })} />
      )}
    </>
  );
}

function JobFields({ form, set, picked }: { form: JobForm; set: SetForm; picked: Picked }) {
  const presets = usePresets().data ?? [];
  return (
    <div className="flex flex-col gap-4">
      <Field
        label="Preset"
        hint="Each preset maps to a render preset installed in Resolve Studio on the render nodes."
      >
        <Select value={form.preset} onChange={(e) => set({ preset: e.target.value })}>
          {presets.map((p) => (
            <option key={p.uuid} value={p.uuid}>
              {p.name} — {p.codec} {p.width}×{p.height}
            </option>
          ))}
        </Select>
      </Field>
      <ScopeFields form={form} set={set} picked={picked} />
      <Field label="Priority">
        <Select value={form.priority} onChange={(e) => set({ priority: Number(e.target.value) })}>
          <option value={10}>High (10)</option>
          <option value={5}>Normal (5)</option>
          <option value={0}>Low (0)</option>
        </Select>
      </Field>
      <Toggle
        checked={form.rerender}
        onChange={(rerender) => set({ rerender })}
        label="Re-render clips that already have this proxy"
      />
    </div>
  );
}

// POST /api/v1/proxy-jobs {project, preset, clips[], priority, rerender}, with an Idempotency-Key.
export function NewJobModal({
  selection = [],
  onClose,
}: {
  selection?: Uuid[];
  onClose: () => void;
}) {
  const projectId = useProjectId();
  const presets = usePresets().data ?? [];
  const clips = useClips(projectId).data ?? NO_CLIPS;
  const [picked, setPicked] = useState<ReadonlySet<Uuid>>(() => new Set(selection));
  const create = useCreateProxyJob(projectId);
  const [form, setForm] = useState<JobForm>({
    preset: "",
    scope: selection.length ? "selection" : "missing",
    rolls: [],
    priority: 5,
    rerender: false,
  });
  const set = (patch: Partial<JobForm>) => setForm((f) => ({ ...f, ...patch }));
  const preset = form.preset || defaultPreset(presets);
  const chosen = pickClips(clips, form.scope, { selection: picked, rolls: form.rolls, preset });
  const submit = () =>
    create.mutate(
      {
        project: projectId,
        preset,
        clips: chosen,
        priority: form.priority,
        rerender: form.rerender,
      },
      { onSuccess: onClose },
    );
  return (
    <Modal
      title="New transcode job"
      width="max-w-3xl"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={submit}
            disabled={!preset || chosen.length === 0 || create.isPending}
          >
            Queue {chosen.length} clips
          </Button>
        </>
      }
    >
      <JobFields
        form={{ ...form, preset }}
        set={set}
        picked={{ clips, selected: picked, onChange: setPicked }}
      />
    </Modal>
  );
}
