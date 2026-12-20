import { useState } from "react";
import { useUpdateProject } from "@/api/mutations";
import { useProjectFields } from "@/api/queries";
import type { Project, ProjectField, ProjectUpdate } from "@/api/types";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { FolderPreview } from "./FolderPreview";
import { fieldPayload, fieldProblem, type FieldValues } from "./ProjectFieldInputs";
import { CodeNameInputs, fieldErrors, ProjectDetails } from "./projectFormParts";

// Edit project: fix a typo in the code, name or project fields after creating a project.
// Until the project has files the folder follows these (the server renames it on disk); once it
// has files the code is locked and the folder stays put.

type FieldUpdate = NonNullable<ProjectUpdate["fields"]>;

const text = (v: unknown) => (v === undefined || v === null ? "" : String(v));

const initialValues = (fields: Record<string, unknown>): FieldValues =>
  Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, text(v)]));

/** The project fields that differ from what the project has; a cleared one is sent as null. */
function fieldChanges(defs: ProjectField[], before: Record<string, unknown>, values: FieldValues) {
  const after = fieldPayload(defs, values);
  const out: FieldUpdate = {};
  for (const { key } of defs) {
    if (text(after[key]) === text(before[key])) continue;
    out[key] = after[key] ?? null;
  }
  return out;
}

/** Only the keys that changed. */
function changes(project: Project, form: Form, defs: ProjectField[], values: FieldValues) {
  const body: ProjectUpdate = {};
  if (form.code.trim() !== project.code) body.code = form.code.trim();
  if (form.name.trim() !== project.name) body.name = form.name.trim();
  const fields = fieldChanges(defs, project.fields, values);
  if (Object.keys(fields).length > 0) body.fields = fields;
  return body;
}

interface Form {
  code: string;
  name: string;
}

function FolderNote({ project, request, fields }: FolderNoteProps) {
  if (project.has_files) {
    return (
      <div className="col-span-2 rounded-md border border-line bg-panel px-3 py-2 text-xs text-faint">
        The folder stays at <span className="break-all font-mono text-fg">{project.root_path}</span>
        .
      </div>
    );
  }
  return <FolderPreview request={request} fields={fields} current={project.root_path} />;
}

interface FolderNoteProps {
  project: Project;
  request: { code: string; name: string; fields: Record<string, string | number> };
  fields: ProjectField[];
}

function useEditForm(project: Project) {
  const defs = useProjectFields().data ?? [];
  const [form, setForm] = useState<Form>({ code: project.code, name: project.name });
  const [values, setValues] = useState<FieldValues>(() => initialValues(project.fields));
  const [touched, setTouched] = useState(false);
  return {
    defs,
    form,
    values,
    touched,
    setTouched,
    set: (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch })),
    setValue: (key: string, value: string) => setValues((v) => ({ ...v, [key]: value })),
    body: changes(project, form, defs, values),
    blocked: defs.some((f) => fieldProblem(f, values[f.key]) !== null),
  };
}

export function EditProjectModal({ project, onClose }: { project: Project; onClose: () => void }) {
  const update = useUpdateProject(project.uuid);
  const edit = useEditForm(project);
  const errors = fieldErrors(update.error);
  const unchanged = Object.keys(edit.body).length === 0;
  const empty = !edit.form.code.trim() || !edit.form.name.trim();
  const submit = () => {
    edit.setTouched(true);
    if (edit.blocked) return;
    update.mutate({ body: edit.body, version: project.version }, { onSuccess: onClose });
  };
  return (
    <Modal
      title="Edit project"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={submit}
            disabled={unchanged || empty || update.isPending}
          >
            Save changes
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-4">
        <CodeNameInputs
          code={edit.form.code}
          name={edit.form.name}
          onChange={edit.set}
          errors={errors}
          codeLocked={project.has_files}
          codeHint={project.has_files ? "Locked: this project already has files." : undefined}
        />
        <ProjectDetails
          values={edit.values}
          setValue={edit.setValue}
          errors={errors}
          touched={edit.touched}
        />
        <FolderNote
          project={project}
          fields={edit.defs}
          request={{
            code: edit.form.code.trim(),
            name: edit.form.name.trim(),
            fields: fieldPayload(edit.defs, edit.values),
          }}
        />
      </div>
    </Modal>
  );
}
