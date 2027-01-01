import type { FieldChoice, TypeChoice } from "@/api/copyChoices";
import type { ServerCopy } from "../../../shared/copies";
import { lastFolder } from "./copyText";

// What was chosen for each folder, and the copy it makes.

export type Value = string | boolean;

export interface RowValues {
  type?: string;
  /** Kept when the type changes, so nothing has to be typed twice. */
  fields: Record<string, Value>;
}

export const EMPTY_ROW: RowValues = { fields: {} };

/** What was filled in, else what the field starts as. */
export const fieldValue = (field: FieldChoice, folder: string, row: RowValues): Value =>
  row.fields[field.key] ?? (field.names_folder ? lastFolder(folder) : "");

const clean = (value: Value) => (typeof value === "string" ? value.trim() : value);

/** The labels of fields the folder can't do without. */
export const missingFields = (type: TypeChoice, folder: string, row: RowValues) =>
  type.fields
    .filter((field) => field.required && clean(fieldValue(field, folder, row)) === "")
    .map((field) => field.label);

/** The copy a row makes, or null while something is missing. */
export function toCopy(
  source: string,
  home: string,
  type: TypeChoice | undefined,
  row: RowValues,
): ServerCopy | null {
  if (!type || missingFields(type, source, row).length > 0) return null;
  const values = type.fields.map((f) => [f.key, clean(fieldValue(f, source, row))] as const);
  return {
    source,
    home,
    type: type.key,
    fields: Object.fromEntries(values.filter(([, value]) => value !== "")),
    keepsName: !type.fields.some((field) => field.names_folder),
  };
}
