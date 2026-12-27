import { Select } from "@/components/ui/Field";

export interface Option {
  value: string;
  label: string;
}

export const uuidOptions = <T extends { uuid: string }>(rows: T[], label: (row: T) => string) =>
  rows.map((row): Option => ({ value: row.uuid, label: label(row) }));

export const keyOptions = (rows: Array<{ key: string; label: string }>) =>
  rows.map((row): Option => ({ value: row.key, label: row.label }));

export const KEEP_OPTIONS: Option[] = [
  { value: "all", label: "Keep all folders" },
  { value: "together", label: "Keep only what must stay together" },
];

/** A compact dropdown; `empty` is what no choice reads as. */
export function Pick(props: {
  label: string;
  value: string | null | undefined;
  onChange: (value: string) => void;
  options: Option[];
  empty: string;
  disabled?: boolean;
}) {
  return (
    <Select
      aria-label={props.label}
      className="h-7 min-w-0 text-xs"
      value={props.value ?? ""}
      disabled={props.disabled}
      onChange={(e) => props.onChange(e.target.value)}
    >
      <option value="">{props.empty}</option>
      {props.options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </Select>
  );
}
