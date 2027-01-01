import type { FieldChoice, PathChoice, TypeChoice } from "@/api/copyChoices";
import type { ServerCopy } from "../../../shared/copies";
import { lastFolder } from "./copyText";

// What was chosen for each folder, and the copy it makes.

export type Value = string | boolean;

export interface RowValues {
  type?: string;
  /** The name of a path people made; without one, the standard path. */
  path?: string | null;
  /** Kept when the type changes, so nothing has to be typed twice. */
  fields: Record<string, Value>;
}

export const EMPTY_ROW: RowValues = { fields: {} };

/** What was filled in, else what the field starts as. */
export const fieldValue = (field: FieldChoice, folder: string, row: RowValues): Value =>
  row.fields[field.key] ?? (field.names_folder ? lastFolder(folder) : "");

const clean = (value: Value) => (typeof value === "string" ? value.trim() : value);

/** The path a row uses: the one that was picked, unless it is gone. */
export const pathOf = (type: TypeChoice, row: RowValues): PathChoice =>
  type.paths.find((path) => path.name === (row.path ?? null)) ?? type.paths[0];

/** The labels of fields its path can't do without. */
export const missingFields = (type: TypeChoice, folder: string, row: RowValues) =>
  type.fields
    .filter((field) => pathOf(type, row).required.includes(field.key))
    .filter((field) => clean(fieldValue(field, folder, row)) === "")
    .map((field) => field.label);

/** What was filled in, by field; blank ones are left out. */
export function filledIn(type: TypeChoice, source: string, row: RowValues): ServerCopy["fields"] {
  const values = type.fields.map((f) => [f.key, clean(fieldValue(f, source, row))] as const);
  return Object.fromEntries(values.filter(([, value]) => value !== ""));
}

/** The copy a row makes, or null while something is missing. */
export function toCopy(
  source: string,
  home: string,
  location: string | null,
  type: TypeChoice | undefined,
  row: RowValues,
): ServerCopy | null {
  if (!type || missingFields(type, source, row).length > 0) return null;
  const { name, shared } = pathOf(type, row);
  const fields = filledIn(type, source, row);
  return { source, home, location, type: type.key, pathName: name, fields, keepsName: shared };
}
