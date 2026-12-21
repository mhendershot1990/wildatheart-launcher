import { useState } from "react";
import { useCreateProject } from "@/api/mutations";
import { useProjectFields } from "@/api/queries";
import type { ProjectCreate } from "@/api/types";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { FolderPreview } from "./FolderPreview";
import { fieldPayload, fieldProblem, type FieldValues } from "./ProjectFieldInputs";
import { CodeNameInputs, fieldErrors, ProjectDetails } from "./projectFormParts";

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

const SUGGESTED_HINT = "Suggested from the studio's code template. Type to change it.";

interface FieldsProps {
  form: ProjectCreate;
  set: (patch: Partial<ProjectCreate>) => void;
  errors: Record<string, string>;
  codeHint?: string;
}

function IdentityFields({ form, set, errors, codeHint }: FieldsProps) {
  return (
    <>
      <CodeNameInputs
        code={form.code}
        name={form.name}
        onChange={set}
        errors={errors}
        codeHint={codeHint}
      />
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

/** The form with the server's suggested code in it while the code input is left empty: typing
 *  in it keeps the typed code, clearing it follows the suggestion again. */
function useSuggestedCode(typed: ProjectCreate) {
  const [suggested, setSuggested] = useState<string | null>(null);
  const following = typed.code === "" && suggested !== null;
  const form = typed.code === "" && suggested !== null ? { ...typed, code: suggested } : typed;
  return { form, following, setSuggested };
}

export function NewProjectModal({ onClose }: { onClose: () => void }) {
  const create = useCreateProject();
  const fields = useProjectFields().data ?? [];
  const [typed, setForm] = useState(EMPTY);
  const { form, following, setSuggested } = useSuggestedCode(typed);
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
        <IdentityFields
          form={form}
          set={set}
          errors={errors}
          codeHint={following ? SUGGESTED_HINT : undefined}
        />
        <StorageFields form={form} set={set} errors={errors} />
        <ProjectDetails values={values} setValue={setValue} errors={errors} touched={touched} />
        <FolderPreview
          onSuggestedCode={setSuggested}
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
