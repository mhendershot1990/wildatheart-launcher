import { ApiError } from "@/api/client";
import { useProjectFields } from "@/api/queries";
import { Field, Input } from "@/components/ui/Field";
import { ProjectFieldInputs, type FieldValues } from "./ProjectFieldInputs";

// Pieces shared by the New project and Edit project forms.

/** Field-level messages from a 422 validation_failed response. */
export function fieldErrors(err: unknown): Record<string, string> {
  if (!(err instanceof ApiError) || err.code !== "validation_failed") return {};
  const fields = (err.details.fields ?? []) as Array<{ loc: string[]; msg: string }>;
  return Object.fromEntries(fields.map((f) => [f.loc[f.loc.length - 1], f.msg]));
}

export function CodeNameInputs({
  code,
  name,
  onChange,
  errors,
  codeHint,
  codeLocked = false,
}: {
  code: string;
  name: string;
  onChange: (patch: { code?: string; name?: string }) => void;
  errors: Record<string, string>;
  codeHint?: string;
  codeLocked?: boolean;
}) {
  return (
    <>
      <Field label="Project code" hint={errors.code ?? codeHint}>
        <Input
          value={code}
          disabled={codeLocked}
          className={codeLocked ? "opacity-60" : undefined}
          onChange={(e) => onChange({ code: e.target.value })}
          placeholder="WAH-2026-017"
        />
      </Field>
      <Field label="Project name" hint={errors.name}>
        <Input value={name} onChange={(e) => onChange({ name: e.target.value })} />
      </Field>
    </>
  );
}

/** The admin-defined project fields, under a short explanation. */
export function ProjectDetails({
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
