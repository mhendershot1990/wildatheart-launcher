import { useState } from "react";
import { ApiError } from "@/api/client";
import { useCreateProject } from "@/api/mutations";
import type { ProjectCreate } from "@/api/types";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";

const FPS_OPTIONS: Array<[string, string]> = [
  ["24000/1001", "23.976"],
  ["24", "24"],
  ["25", "25"],
  ["30000/1001", "29.97"],
  ["50", "50"],
  ["60000/1001", "59.94"],
];

const EMPTY: ProjectCreate = {
  code: "",
  name: "",
  client: "",
  root_path: "",
  default_fps: "24000/1001",
  required_copies: 2,
  destination_template: "Footage/D{day:02}/{camera}/{roll}",
};

/** Field-level messages from a 422 validation_failed response. */
function fieldErrors(err: unknown): Record<string, string> {
  if (!(err instanceof ApiError) || err.code !== "validation_failed") return {};
  const fields = (err.details.fields ?? []) as Array<{ loc: string[]; msg: string }>;
  return Object.fromEntries(fields.map((f) => [f.loc[f.loc.length - 1], f.msg]));
}

interface FieldsProps {
  form: ProjectCreate;
  set: (patch: Partial<ProjectCreate>) => void;
  errors: Record<string, string>;
}

function IdentityFields({ form, set, errors }: FieldsProps) {
  return (
    <>
      <Field label="Code" hint={errors.code}>
        <Input
          value={form.code}
          onChange={(e) => set({ code: e.target.value })}
          placeholder="WAH-2026-017"
        />
      </Field>
      <Field label="Name" hint={errors.name}>
        <Input value={form.name} onChange={(e) => set({ name: e.target.value })} />
      </Field>
      <Field label="Client">
        <Input value={form.client ?? ""} onChange={(e) => set({ client: e.target.value })} />
      </Field>
      <Field label="Default FPS">
        <Select
          value={form.default_fps ?? ""}
          onChange={(e) => set({ default_fps: e.target.value })}
        >
          {FPS_OPTIONS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      </Field>
    </>
  );
}

function StorageFields({ form, set, errors }: FieldsProps) {
  return (
    <>
      <Field
        label="Required copies"
        hint={errors.required_copies ?? "Verified destinations before a card is safe to format"}
      >
        <Input
          type="number"
          min={1}
          max={10}
          value={form.required_copies}
          onChange={(e) => set({ required_copies: Number(e.target.value) })}
        />
      </Field>
      <Field
        label="Root path (on NAS)"
        hint={errors.root_path ?? "Leave empty for Projects/<code>"}
      >
        <Input value={form.root_path ?? ""} onChange={(e) => set({ root_path: e.target.value })} />
      </Field>
      <div className="col-span-2">
        <Field
          label="Destination template"
          hint={errors.destination_template ?? "Tokens: {day:02} {camera} {roll}"}
        >
          <Input
            className="font-mono"
            value={form.destination_template}
            onChange={(e) => set({ destination_template: e.target.value })}
          />
        </Field>
      </div>
    </>
  );
}

export function NewProjectModal({ onClose }: { onClose: () => void }) {
  const create = useCreateProject();
  const [form, setForm] = useState(EMPTY);
  const set = (patch: Partial<ProjectCreate>) => setForm((f) => ({ ...f, ...patch }));
  const errors = fieldErrors(create.error);
  const submit = () =>
    create.mutate(
      { ...form, client: form.client || null, root_path: form.root_path || null },
      { onSuccess: onClose },
    );
  return (
    <Modal
      title="New project"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={submit}
            disabled={!form.code || !form.name || create.isPending}
          >
            Create project
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-4">
        <IdentityFields form={form} set={set} errors={errors} />
        <StorageFields form={form} set={set} errors={errors} />
      </div>
    </Modal>
  );
}
