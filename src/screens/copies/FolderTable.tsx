import type { FieldChoice, TypeChoice } from "@/api/copyChoices";
import { Select } from "@/components/ui/Field";
import { cx } from "@/lib/cx";
import { lastFolder } from "./copyText";
import { FieldInput } from "./FieldInput";
import { EMPTY_ROW, fieldValue, type RowValues, type Value } from "./rows";

export interface RowGoal {
  text: string;
  isProblem?: boolean;
}

interface Props {
  folders: string[];
  types: TypeChoice[];
  values: Record<string, RowValues>;
  goals: RowGoal[];
  selected: string[];
  onSelect: (folders: string[]) => void;
  onType: (folder: string, type: string) => void;
  onField: (folder: string, key: string, value: Value) => void;
}

/** The fields of every type chosen so far, each once. */
function columnsOf({ types, values }: Props): FieldChoice[] {
  const chosen = new Set(Object.values(values).map((row) => row.type));
  const fields = types.filter((type) => chosen.has(type.key)).flatMap((type) => type.fields);
  return [...new Map(fields.map((field) => [field.key, field])).values()];
}

function Row({ table, index, columns }: { table: Props; index: number; columns: FieldChoice[] }) {
  const { types, values, goals, selected, onSelect, onType, onField } = table;
  const folder = table.folders[index];
  const name = lastFolder(folder);
  const row = values[folder] ?? EMPTY_ROW;
  const fields = types.find((type) => type.key === row.type)?.fields ?? [];
  const isSelected = selected.includes(folder);
  const others = selected.filter((f) => f !== folder);
  return (
    <tr className="border-t border-line align-top">
      <td className="py-2 pr-3">
        <button
          type="button"
          aria-pressed={isSelected}
          onClick={() => onSelect(isSelected ? others : [...others, folder])}
          className={cx(
            "h-8 rounded-md px-2 font-mono",
            isSelected ? "bg-accent/20 text-accent" : "hover:bg-hover",
          )}
        >
          {name}
        </button>
      </td>
      <td className="py-2 pr-3">
        <Select
          className="min-w-48"
          aria-label={`What it is, ${name}`}
          value={row.type ?? ""}
          onChange={(e) => onType(folder, e.target.value)}
        >
          <option value="">Don&apos;t copy</option>
          {types.map((type) => (
            <option key={type.key} value={type.key}>
              {type.label}
            </option>
          ))}
        </Select>
      </td>
      {columns.map(({ key }) => {
        const field = fields.find((f) => f.key === key);
        return (
          <td key={key} className="py-2 pr-3">
            {field && (
              <FieldInput
                field={field}
                row={name}
                value={fieldValue(field, folder, row)}
                onChange={(value) => onField(folder, key, value)}
              />
            )}
          </td>
        );
      })}
      <td className="py-2 font-mono text-[11px] break-all">
        <span className={goals[index].isProblem ? "text-err" : "text-muted"}>
          {goals[index].text}
        </span>
      </td>
    </tr>
  );
}

/** What each folder is, its fields, and where it goes. */
export function FolderTable(props: Props) {
  const columns = columnsOf(props);
  return (
    <table className="w-full text-xs">
      <thead className="text-left text-faint">
        <tr>
          {["From", "What it is", ...columns.map((c) => c.label), "Goes to"].map((title) => (
            <th key={title} className="py-1.5 pr-3 font-medium">
              {title}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {props.folders.map((folder, index) => (
          <Row key={folder} table={props} index={index} columns={columns} />
        ))}
      </tbody>
    </table>
  );
}
