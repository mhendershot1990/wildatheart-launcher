import type { ReactNode } from "react";
import { ApiError } from "@/api/client";
import type { ProjectField } from "@/api/types";
import { Field, Hint, Input } from "@/components/ui/Field";
import { ProjectFieldInputs, type FieldValues } from "./ProjectFieldInputs";

// Pieces shared by the New project and Edit project forms: the questions up front (the name and
// every required project field), and the rest for "More options".

/** Messages by field from a refused save. */
export function fieldErrors(err: unknown): Record<string, string> {
  if (!(err instanceof ApiError)) return {};
  if (err.code === "project_code_taken") return { code: err.message };
  if (err.code !== "validation_failed") return {};
  const fields = (err.details.fields ?? []) as Array<{ loc: string[]; msg: string }>;
  return Object.fromEntries(fields.map((f) => [f.loc[f.loc.length - 1], f.msg]));
}

export interface FieldsState {
  fields: ProjectField[];
  values: FieldValues;
  setValue: (key: string, value: string) => void;
  errors: Record<string, string>;
  touched: boolean;
}

function Inputs({ state, show }: { state: FieldsState; show: (f: ProjectField) => boolean }) {
  return (
    <ProjectFieldInputs
      fields={state.fields.filter(show)}
      values={state.values}
      onChange={state.setValue}
      errors={state.errors}
      touched={state.touched}
    />
  );
}

/** Choices first (the program), then the name, texts, and dates last. */
export function Questions({
  state,
  name,
  setName,
}: {
  state: FieldsState;
  name: string;
  setName: (name: string) => void;
}) {
  const missing = state.touched && !name.trim() ? "Required" : null;
  return (
    <>
      <Inputs state={state} show={(f) => f.required && f.field_type === "choice"} />
      <Field label="Project name" hint={<Hint problem={state.errors.name ?? missing} />}>
        <Input aria-label="Project name" value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Inputs
        state={state}
        show={(f) => f.required && (f.field_type === "text" || f.field_type === "number")}
      />
      <Inputs state={state} show={(f) => f.required && f.field_type === "date"} />
    </>
  );
}

export const OptionalFields = ({ state }: { state: FieldsState }) => (
  <Inputs state={state} show={(f) => !f.required} />
);

export function CodeInput({
  code,
  onChange,
  problem,
  note,
  locked = false,
}: {
  code: string;
  onChange: (code: string) => void;
  problem: string | null;
  note?: ReactNode;
  locked?: boolean;
}) {
  return (
    <Field label="Project code" hint={<Hint problem={problem} note={note} />}>
      <Input
        aria-label="Project code"
        value={code}
        disabled={locked}
        className={locked ? "opacity-60" : undefined}
        onChange={(e) => onChange(e.target.value)}
      />
    </Field>
  );
}
