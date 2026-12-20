import type { ProjectField, ProjectFieldOption } from "@/api/types";
import { Field, Input, Select } from "@/components/ui/Field";

// Inputs for the admin-defined project fields (Admin → Project fields: Program, Publish date …).
// Which fields exist comes from GET /project-fields, so nothing here names a studio's fields.

/** What the user typed or picked, by field key; "" when left empty. */
export type FieldValues = Record<string, string>;

/** The `fields` to send: empty ones left out, numbers as numbers. */
export function fieldPayload(
  fields: ProjectField[],
  values: FieldValues,
): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const field of fields) {
    const value = (values[field.key] ?? "").trim();
    if (value === "") continue;
    out[field.key] = field.field_type === "number" ? Number(value) : value;
  }
  return out;
}

/** Why a typed value won't be accepted, or null. Mirrors the server's checks. */
export function fieldProblem(field: ProjectField, raw: string | undefined): string | null {
  const value = (raw ?? "").trim();
  if (value === "") return field.required ? "Required" : null;
  if (field.field_type === "number" && Number.isNaN(Number(value))) return "Must be a number";
  return patternProblem(field, value);
}

function patternProblem(field: ProjectField, value: string): string | null {
  if (field.field_type !== "text" || !field.pattern) return null;
  return matches(field.pattern, value) ? null : `Must match ${field.pattern}`;
}

function matches(pattern: string, value: string): boolean {
  try {
    return new RegExp(`^(?:${pattern})$`).test(value);
  } catch {
    return true; // a pattern JS can't read: leave it to the server
  }
}

const active = <T extends { archived_at: string | null; sort_order: number }>(items: T[]) =>
  items.filter((i) => i.archived_at === null).sort((a, b) => a.sort_order - b.sort_order);

/** "Display name (CODE)", or just the code when there's no separate name. */
const optionText = (o: ProjectFieldOption) =>
  o.label === o.value ? o.value : `${o.label} (${o.value})`;

const renderOptions = (options: ProjectFieldOption[]) =>
  options.map((o) => (
    <option key={o.uuid} value={o.value}>
      {optionText(o)}
    </option>
  ));

/** The offered options: under an <optgroup> per active group, then any without one.
 *  Options in an archived group aren't offered. */
function ChoiceOptions({ field }: { field: ProjectField }) {
  const archived = new Set(field.groups.filter((g) => g.archived_at !== null).map((g) => g.code));
  const options = active(field.options).filter((o) => o.group === null || !archived.has(o.group));
  const groups = active(field.groups);
  const codes = new Set(groups.map((g) => g.code));
  const ungrouped = options.filter((o) => o.group === null || !codes.has(o.group));
  return (
    <>
      {groups.map((g) => {
        const inGroup = options.filter((o) => o.group === g.code);
        if (!inGroup.length) return null;
        return (
          <optgroup key={g.uuid} label={g.label}>
            {renderOptions(inGroup)}
          </optgroup>
        );
      })}
      {renderOptions(ungrouped)}
    </>
  );
}

interface InputProps {
  field: ProjectField;
  value: string;
  onChange: (value: string) => void;
}

function FieldInput({ field, value, onChange }: InputProps) {
  const label = field.label;
  if (field.field_type === "choice") {
    return (
      <Select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Choose…</option>
        <ChoiceOptions field={field} />
      </Select>
    );
  }
  const type =
    field.field_type === "date" ? "date" : field.field_type === "number" ? "number" : "text";
  return (
    <Input
      aria-label={label}
      type={type}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

export function ProjectFieldInputs({
  fields,
  values,
  onChange,
  errors,
  touched,
}: {
  fields: ProjectField[];
  values: FieldValues;
  onChange: (key: string, value: string) => void;
  /** Messages from the server's 422, by field key. */
  errors: Record<string, string>;
  /** Show "Required" and pattern hints only after the user tried to create. */
  touched: boolean;
}) {
  return (
    <>
      {fields.map((field) => {
        const problem = touched ? fieldProblem(field, values[field.key]) : null;
        return (
          <Field
            key={field.key}
            label={field.required ? `${field.label} *` : field.label}
            hint={errors[field.key] ?? problem ?? `{${field.key}} in path templates`}
          >
            <FieldInput
              field={field}
              value={values[field.key] ?? ""}
              onChange={(value) => onChange(field.key, value)}
            />
          </Field>
        );
      })}
    </>
  );
}
