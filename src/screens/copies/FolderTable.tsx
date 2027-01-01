import type { FieldChoice, TypeChoice } from "@/api/copyChoices";
import { Select } from "@/components/ui/Field";
import { cx } from "@/lib/cx";
import { lastFolder } from "./copyText";
import { FieldInput } from "./FieldInput";
import { hasPathChoice, PathSelect } from "./PathSelect";
import { EMPTY_ROW, fieldValue, pathOf, type RowValues, type Value } from "./rows";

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
  canEditPaths: boolean;
  onSelect: (folders: string[]) => void;
  onType: (folder: string, type: string) => void;
  onField: (folder: string, key: string, value: Value) => void;
  onPath: (folder: string, path: string | null) => void;
  onBuild: (folder: string, isNew: boolean) => void;
}

/** The fields of every type chosen so far, each once. */
function columnsOf(chosen: TypeChoice[]): FieldChoice[] {
  const fields = chosen.flatMap((type) => type.fields);
  return [...new Map(fields.map((field) => [field.key, field])).values()];
}

interface RowProps {
  table: Props;
  index: number;
  columns: FieldChoice[];
  showPaths: boolean;
}

/** What is filled in for a folder once it is clear what it is. */
function Details({ table, index, columns, showPaths }: RowProps) {
  const { types, values, canEditPaths, onField, onPath, onBuild } = table;
  const folder = table.folders[index];
  const name = lastFolder(folder);
  const row = values[folder] ?? EMPTY_ROW;
  const type = types.find((type) => type.key === row.type);
  return (
    <>
      {showPaths && (
        <td className="py-2 pr-3">
          {type && (
            <PathSelect
              type={type}
              row={name}
              values={row}
              canEdit={canEditPaths}
              onPick={(path) => onPath(folder, path)}
              onBuild={(isNew) => onBuild(folder, isNew)}
            />
          )}
        </td>
      )}
      {columns.map(({ key }) => {
        const field = type?.fields.find((f) => f.key === key);
        return (
          <td key={key} className="py-2 pr-3">
            {type && field && (
              <FieldInput
                field={field}
                isRequired={pathOf(type, row).required.includes(key)}
                row={name}
                value={fieldValue(field, folder, row)}
                onChange={(value) => onField(folder, key, value)}
              />
            )}
          </td>
        );
      })}
    </>
  );
}

function Row(props: RowProps) {
  const { table, index } = props;
  const { types, values, goals, selected, onSelect, onType } = table;
  const folder = table.folders[index];
  const name = lastFolder(folder);
  const row = values[folder] ?? EMPTY_ROW;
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
          aria-label={`Asset type, ${name}`}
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
      <Details {...props} />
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
  const picked = new Set(Object.values(props.values).map((row) => row.type));
  const chosen = props.types.filter((type) => picked.has(type.key));
  const columns = columnsOf(chosen);
  const showPaths = chosen.some((type) => hasPathChoice(type, props.canEditPaths));
  const titles = ["From", "Asset type", ...(showPaths ? ["Path"] : [])];
  return (
    <table className="w-full text-xs">
      <thead className="text-left text-faint">
        <tr>
          {[...titles, ...columns.map((c) => c.label), "Goes to"].map((title) => (
            <th key={title} className="py-1.5 pr-3 font-medium">
              {title}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {props.folders.map((folder, index) => (
          <Row key={folder} table={props} index={index} columns={columns} showPaths={showPaths} />
        ))}
      </tbody>
    </table>
  );
}
