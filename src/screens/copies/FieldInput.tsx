import { useId } from "react";
import type { FieldChoice } from "@/api/copyChoices";
import { Input, Select } from "@/components/ui/Field";
import type { Value } from "./rows";

interface Props {
  field: FieldChoice;
  isRequired: boolean;
  /** The row it is for, so each box has its own name. */
  row: string;
  value: Value;
  onChange: (value: Value) => void;
}

const YES_NO = { "": "", yes: true, no: false } as const;

function Menu({ field, row, value, onChange }: Props) {
  const isYesNo = field.kind === "yes_no";
  const shown = typeof value === "boolean" ? (value ? "yes" : "no") : value;
  return (
    <Select
      aria-label={`${field.label}, ${row}`}
      value={shown}
      onChange={({ target }) =>
        onChange(isYesNo ? YES_NO[target.value as keyof typeof YES_NO] : target.value)
      }
    >
      <option value="" />
      {(isYesNo ? ["yes", "no"] : field.choices).map((choice) => (
        <option key={choice}>{choice}</option>
      ))}
    </Select>
  );
}

/** A box for any field the server describes. */
export function FieldInput(props: Props) {
  const { field, row, value, onChange } = props;
  const list = useId();
  if (field.kind === "choice" || field.kind === "yes_no") return <Menu {...props} />;
  return (
    <>
      <Input
        aria-label={`${field.label}, ${row}`}
        type={field.kind === "date" ? "date" : "text"}
        list={field.known.length > 0 ? list : undefined}
        placeholder={props.isRequired ? "Needed" : ""}
        value={String(value)}
        onChange={(e) => onChange(e.target.value)}
      />
      <datalist id={list}>
        {field.known.map((known) => (
          <option key={known} value={known} />
        ))}
      </datalist>
    </>
  );
}
