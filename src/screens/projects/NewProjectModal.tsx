import { useState } from "react";
import { useCreateProject } from "@/api/mutations";
import { useProjectFields, useProjects } from "@/api/queries";
import type { ProjectField } from "@/api/types";
import { Button } from "@/components/ui/Button";
import { Field, Hint, Input } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { MoreOptions } from "@/components/ui/MoreOptions";
import { useSession } from "@/state/session";
import { FolderPreview, useFolderPreview } from "./FolderPreview";
import { fieldPayload, fieldProblem, type FieldValues } from "./ProjectFieldInputs";
import { codeFromAnswers, codeProblem } from "./projectCode";
import { CodeInput, fieldErrors, OptionalFields, Questions } from "./projectFormParts";

const EMPTY = { code: "", name: "", client: "", root_path: "", required_copies: 2 };
type Form = typeof EMPTY;

const copiesProblem = (n: number) =>
  Number.isInteger(n) && n >= 1 && n <= 10 ? null : "From 1 to 10.";

/** The typed code, else the server's suggestion, else one made from the answers. */
function useCode(form: Form, fields: ProjectField[], answers: Record<string, string | number>) {
  const suggestion = useFolderPreview({ code: null, name: null, root_path: null, fields: answers });
  const projects = useProjects().data ?? [];
  const used = projects.map((p) => p.code);
  const own = codeFromAnswers(fields, answers, form.name, used);
  return {
    code: form.code.trim() || suggestion.data?.suggested_code || own,
    checking: suggestion.checking,
  };
}

function useNewProject() {
  const query = useProjectFields();
  const fields = query.data ?? [];
  const [form, setForm] = useState(EMPTY);
  const [values, setValues] = useState<FieldValues>({});
  const answers = fieldPayload(fields, values);
  const { code, checking } = useCode(form, fields, answers);
  const request = {
    code: code || null,
    name: form.name.trim() || null,
    root_path: form.root_path.trim() || null,
    fields: answers,
  };
  const preview = useFolderPreview(request);
  return {
    query,
    fields,
    form,
    values,
    code,
    request,
    preview,
    checking: checking || preview.checking,
    set: (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch })),
    setValue: (key: string, value: string) => setValues((v) => ({ ...v, [key]: value })),
  };
}

interface CopiesProps {
  copies: number;
  onChange: (copies: number) => void;
  /** The server's message, if it refused the number. */
  refused?: string;
}

function CopiesInput({ copies, onChange, refused }: CopiesProps) {
  return (
    <Field
      label="Required copies"
      hint={
        <Hint
          problem={refused ?? copiesProblem(copies)}
          note="Verified copies before a card is safe to format."
        />
      }
    >
      <Input
        aria-label="Required copies"
        type="number"
        min={1}
        max={10}
        value={copies || ""}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </Field>
  );
}

interface OptionsProps {
  form: Form;
  code: string;
  set: (patch: Partial<Form>) => void;
  errors: Record<string, string>;
  touched: boolean;
}

function Options({ form, code, set, errors, touched }: OptionsProps) {
  const isAdmin = useSession().info?.user.role === "admin";
  const problem = touched || form.code ? codeProblem(code) : null;
  return (
    <>
      <CodeInput
        code={form.code || code}
        onChange={(next) => set({ code: next })}
        problem={errors.code ?? problem}
        note={form.code ? "Clear it to have it filled in again." : "Filled in for you."}
      />
      <Field label="Client">
        <Input value={form.client} onChange={(e) => set({ client: e.target.value })} />
      </Field>
      <CopiesInput
        copies={form.required_copies}
        onChange={(required_copies) => set({ required_copies })}
        refused={errors.required_copies}
      />
      {isAdmin && (
        <Field
          label="Project folder"
          hint={<Hint problem={errors.root_path} note="Leave empty to use the one shown above." />}
        >
          <Input value={form.root_path} onChange={(e) => set({ root_path: e.target.value })} />
        </Field>
      )}
    </>
  );
}

type NewProject = ReturnType<typeof useNewProject>;

/** What still stops the project from being created: in the questions, or under More options. */
function problems({ fields, values, form, code }: NewProject) {
  const bad = (required: boolean) =>
    fields.some((f) => f.required === required && fieldProblem(f, values[f.key]) !== null);
  return {
    questions: bad(true) || !form.name.trim(),
    options:
      bad(false) || copiesProblem(form.required_copies) !== null || codeProblem(code) !== null,
  };
}

function useCreate(project: NewProject, onClose: () => void) {
  const create = useCreateProject();
  const [touched, setTouched] = useState(false);
  const { form, request, code, fields } = project;
  const errors = fieldErrors(create.error);
  const { questions, options } = problems(project);
  const submit = () => {
    setTouched(true);
    if (questions || options) return;
    const body = {
      ...request,
      code,
      name: form.name.trim(),
      client: form.client.trim() || null,
      required_copies: form.required_copies,
    };
    create.mutate(body, { onSuccess: onClose });
  };
  const upFront = new Set(["name", ...fields.filter((f) => f.required).map((f) => f.key)]);
  const refused = Object.keys(errors).some((key) => !upFront.has(key));
  return {
    submit,
    errors,
    touched,
    showOptions: refused || (touched && !questions && options),
    waiting: create.isPending || project.checking || !project.query.data,
  };
}

export function NewProjectModal({ onClose }: { onClose: () => void }) {
  const project = useNewProject();
  const { submit, errors, touched, showOptions, waiting } = useCreate(project, onClose);
  const { fields, form, values, setValue, set } = project;
  const state = { fields, values, setValue, errors, touched };
  return (
    <Modal
      title="New project"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={submit} disabled={waiting}>
            Create project
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {project.query.isError && (
          <p className="text-xs text-err">Couldn&apos;t load the questions from the server.</p>
        )}
        <Questions state={state} name={form.name} setName={(name) => set({ name })} />
        <FolderPreview request={project.request} preview={project.preview} fields={fields} />
        <MoreOptions forceOpen={showOptions}>
          <div className="grid grid-cols-2 gap-4">
            <Options form={form} code={project.code} set={set} errors={errors} touched={touched} />
            <OptionalFields state={state} />
          </div>
        </MoreOptions>
      </div>
    </Modal>
  );
}
