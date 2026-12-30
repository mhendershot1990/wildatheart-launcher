import { useState } from "react";
import { useUpdateProject } from "@/api/mutations";
import { useProjectFields } from "@/api/queries";
import type { Project, ProjectField, ProjectUpdate } from "@/api/types";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { MoreOptions } from "@/components/ui/MoreOptions";
import { FolderPreview, useFolderPreview } from "./FolderPreview";
import { fieldPayload, fieldProblem, type FieldValues } from "./ProjectFieldInputs";
import { codeProblem } from "./projectCode";
import { CodeInput, fieldErrors, OptionalFields, Questions } from "./projectFormParts";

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

function useEditForm(project: Project) {
  const defs = useProjectFields().data ?? [];
  const [form, setForm] = useState<Form>({ code: project.code, name: project.name });
  const [values, setValues] = useState<FieldValues>(() => initialValues(project.fields));
  const request = {
    code: form.code.trim(),
    name: form.name.trim(),
    fields: fieldPayload(defs, values),
  };
  const bad = (required: boolean) =>
    defs.some((f) => f.required === required && fieldProblem(f, values[f.key]) !== null);
  return {
    defs,
    form,
    values,
    request,
    set: (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch })),
    setValue: (key: string, value: string) => setValues((v) => ({ ...v, [key]: value })),
    body: changes(project, form, defs, values),
    badQuestion: bad(true) || !request.name,
    badOption: bad(false) || (!project.has_files && codeProblem(request.code) !== null),
  };
}

function useSave(project: Project, edit: ReturnType<typeof useEditForm>, onClose: () => void) {
  const update = useUpdateProject(project.uuid);
  const [touched, setTouched] = useState(false);
  const { badQuestion, badOption, body } = edit;
  const errors = fieldErrors(update.error);
  const save = () => {
    setTouched(true);
    if (badQuestion || badOption) return;
    update.mutate({ body, version: project.version }, { onSuccess: onClose });
  };
  return {
    save,
    errors,
    touched,
    showOptions: "code" in errors || (touched && !badQuestion && badOption),
    disabled: Object.keys(body).length === 0 || update.isPending,
  };
}

/** The folder follows the answers until the project has files; then it stays put. */
function Folder({ project, edit }: { project: Project; edit: ReturnType<typeof useEditForm> }) {
  const preview = useFolderPreview(edit.request);
  if (!project.has_files) {
    return (
      <FolderPreview
        request={edit.request}
        preview={preview}
        fields={edit.defs}
        current={project.root_path}
      />
    );
  }
  return (
    <div className="rounded-md border border-line bg-bg px-3 py-2 text-xs text-faint">
      This project has files, so the folder stays at{" "}
      <span className="break-all font-mono text-fg">{project.root_path}</span>
    </div>
  );
}

export function EditProjectModal({ project, onClose }: { project: Project; onClose: () => void }) {
  const edit = useEditForm(project);
  const { save, errors, touched, showOptions, disabled } = useSave(project, edit, onClose);
  const { defs: fields, form, values, setValue, set } = edit;
  const state = { fields, values, setValue, errors, touched };
  const locked = project.has_files;
  return (
    <Modal
      title="Edit project"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={save} disabled={disabled}>
            Save changes
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Questions state={state} name={form.name} setName={(name) => set({ name })} />
        <Folder project={project} edit={edit} />
        <MoreOptions forceOpen={showOptions}>
          <div className="grid grid-cols-2 gap-4">
            <CodeInput
              code={form.code}
              onChange={(code) => set({ code })}
              problem={errors.code ?? (locked ? null : codeProblem(form.code.trim()))}
              note={locked ? "Locked: this project already has files." : undefined}
              locked={locked}
            />
            <OptionalFields state={state} />
          </div>
        </MoreOptions>
      </div>
    </Modal>
  );
}
