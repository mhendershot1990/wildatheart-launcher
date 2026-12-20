import { useState } from "react";
import { ApiError } from "@/api/client";
import { useCreateProject } from "@/api/mutations";
import { useProjectFields } from "@/api/queries";
import type { ProjectCreate } from "@/api/types";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { FolderPreview } from "./FolderPreview";
import {
  fieldPayload,
  fieldProblem,
  ProjectFieldInputs,
  type FieldValues,
} from "./ProjectFieldInputs";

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
      <Field label="Project code" hint={errors.code}>
        <Input
          value={form.code}
          onChange={(e) => set({ code: e.target.value })}
          placeholder="WAH-2026-017"
        />
      </Field>
      <Field label="Project name" hint={errors.name}>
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
        label="Project folder (on the NAS)"
        hint={
          errors.root_path ??
          "Leave empty: named from the studio's project folder template. Admins only."
        }
      >
        <Input value={form.root_path ?? ""} onChange={(e) => set({ root_path: e.target.value })} />
      </Field>
    </>
  );
}

function ProjectDetails({
  values,
  setValue,
  errors,
  touched,
}: {
  values: FieldValues;
  setValue: (key: string, value: string) => void;
  errors: Record<string, string>;
  touched: boolean;
}) {
  const query = useProjectFields();
  const fields = query.data ?? [];
  if (query.isError) {
    return <p className="col-span-2 text-xs text-err">Couldn't load the project fields.</p>;
  }
  if (fields.length === 0) return null;
  return (
    <>
      <div className="col-span-2 border-t border-line pt-3 text-xs text-faint">
        Project details, set up by an admin under Project fields. They name the project folder and
        fill tokens like <span className="font-mono">{"{program}"}</span> in paths.
      </div>
      <ProjectFieldInputs
        fields={fields}
        values={values}
        onChange={setValue}
        errors={errors}
        touched={touched}
      />
    </>
  );
}

export function NewProjectModal({ onClose }: { onClose: () => void }) {
  const create = useCreateProject();
  const fields = useProjectFields().data ?? [];
  const [form, setForm] = useState(EMPTY);
  const [values, setValues] = useState<FieldValues>({});
  const [touched, setTouched] = useState(false);
  const set = (patch: Partial<ProjectCreate>) => setForm((f) => ({ ...f, ...patch }));
  const setValue = (key: string, value: string) => setValues((v) => ({ ...v, [key]: value }));
  const errors = fieldErrors(create.error);
  const blocked = fields.some((f) => fieldProblem(f, values[f.key]) !== null);
  const submit = () => {
    setTouched(true);
    if (blocked) return;
    const body = { ...form, client: form.client || null, root_path: form.root_path || null };
    create.mutate({ ...body, fields: fieldPayload(fields, values) }, { onSuccess: onClose });
  };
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
        <ProjectDetails values={values} setValue={setValue} errors={errors} touched={touched} />
        <FolderPreview
          fields={fields}
          request={{
            code: form.code || null,
            name: form.name || null,
            root_path: form.root_path || null,
            fields: fieldPayload(fields, values),
          }}
        />
      </div>
    </Modal>
  );
}
