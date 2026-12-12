import { useState } from "react";
import { useLookups } from "@/api/lookups";
import { useSendResolveJob } from "@/api/mutations";
import { useClips, useRolls } from "@/api/queries";
import { useRecipes } from "@/api/resolveQueries";
import type { Clip, Uuid } from "@/api/types";
import { Button } from "@/components/ui/Button";
import { Field, Select } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { useProjectId } from "@/state/project";
import { ClipPicker } from "./ClipPicker";
import { JobFields, type SetForm } from "./JobFields";
import {
  blockedReason,
  body,
  emptyForm,
  renderable,
  resolved,
  syncsAudio,
  type JobForm,
  type Scope,
} from "./jobForm";
import { useTargets } from "./sendGate";

const NO_CLIPS: Clip[] = [];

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

interface Picked {
  clips: Clip[];
  selected: ReadonlySet<Uuid>;
  onChange: (next: Set<Uuid>) => void;
}

function ScopeFields({ form, set, picked }: { form: JobForm; set: SetForm; picked: Picked }) {
  const lookups = useLookups(useProjectId());
  return (
    <>
      <Field
        label="Clips"
        hint="Only secured clips can be sent. The server makes one job per shoot day."
      >
        <Select value={form.scope} onChange={(e) => set({ scope: e.target.value as Scope })}>
          <option value="selection">Choose clips ({picked.selected.size} selected)</option>
          <option value="rolls">Whole rolls…</option>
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

function sendLabel(form: JobForm, count: number, skipped: number): string {
  const what = form.scope === "rolls" ? "rolls" : "clips";
  return `Send ${count} ${what}${skipped ? ` (${skipped} not secured left out)` : ""}`;
}

// POST /api/v1/resolve-jobs {project, recipe, clips[] | rolls[], target, …}, with an
// Idempotency-Key. Jobs are claimed by a Resolve worker; nothing renders in the launcher.
export function NewJobModal({
  selection = [],
  onClose,
}: {
  selection?: Uuid[];
  onClose: () => void;
}) {
  const projectId = useProjectId();
  const recipes = useRecipes().data ?? [];
  const targets = useTargets();
  const clips = useClips(projectId).data ?? NO_CLIPS;
  const [picked, setPicked] = useState<ReadonlySet<Uuid>>(() => new Set(selection));
  const send = useSendResolveJob();
  const [raw, setForm] = useState<JobForm>(() =>
    emptyForm(selection.length ? "selection" : "rolls"),
  );
  const set: SetForm = (patch) => setForm((f) => ({ ...f, ...patch }));
  const form = resolved(raw, recipes, targets);
  const chosen = clips.filter((c) => picked.has(c.uuid) && renderable(c)).map((c) => c.uuid);
  const count = form.scope === "rolls" ? form.rolls.length : chosen.length;
  const skipped = form.scope === "selection" ? picked.size - chosen.length : 0;
  const blocked = blockedReason(form, targets, count);
  const sync = syncsAudio(recipes.find((r) => r.key === form.recipe));
  const submit = () => send.mutate(body(form, projectId, chosen, sync), { onSuccess: onClose });
  return (
    <Modal
      title="Send to Resolve"
      width="max-w-3xl"
      onClose={onClose}
      footer={
        <>
          {blocked && <span className="mr-auto text-xs text-warn">{blocked}</span>}
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={submit} disabled={blocked !== null || send.isPending}>
            {sendLabel(form, count, skipped)}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <JobFields form={form} set={set} targets={targets} />
        <ScopeFields
          form={form}
          set={set}
          picked={{ clips, selected: picked, onChange: setPicked }}
        />
      </div>
    </Modal>
  );
}
