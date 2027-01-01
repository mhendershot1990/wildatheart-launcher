import type { SaveChoice, TypeChoice } from "@/api/copyChoices";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Field";
import { pathOf, type RowValues } from "./rows";

const NEW = "/new"; // no path is called this: it is never sent

interface Props {
  type: TypeChoice;
  /** The folder's name, so each menu has its own. */
  row: string;
  values: RowValues;
  saveOn: SaveChoice[];
  onPick: (path: string | null) => void;
  onBuild: (isNew: boolean) => void;
}

/** Whether there is anything to choose or make. */
export const hasPathChoice = (type: TypeChoice, saveOn: SaveChoice[]) =>
  type.paths.length > 1 || (type.variables.length > 0 && saveOn.length > 0);

/** Which of the server's paths a folder uses. */
export function PathSelect({ type, row, values, saveOn, onPick, onBuild }: Props) {
  if (!hasPathChoice(type, saveOn)) return null;
  const path = pathOf(type, values);
  const canChange = saveOn.some(({ id }) => id === path.saved_on);
  return (
    <div className="flex items-center gap-1">
      <Select
        className="min-w-32"
        aria-label={`Path, ${row}`}
        value={path.name ?? ""}
        onChange={({ target }) =>
          target.value === NEW ? onBuild(true) : onPick(target.value || null)
        }
      >
        {type.paths.map(({ name }) => (
          <option key={name ?? ""} value={name ?? ""}>
            {name ?? "Standard"}
          </option>
        ))}
        {type.variables.length > 0 && saveOn.length > 0 && <option value={NEW}>New path…</option>}
      </Select>
      {canChange && (
        <Button size="sm" variant="ghost" onClick={() => onBuild(false)}>
          Change
        </Button>
      )}
    </div>
  );
}
