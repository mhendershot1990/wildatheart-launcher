import { errorMessage } from "@/api/client";
import { useCopyChoices } from "@/api/copyChoices";
import { Field, Hint, Select } from "@/components/ui/Field";
import { lastFolder } from "./copyText";

function HomeSelect({
  inside,
  value,
  onPick,
}: {
  inside?: string;
  value: string;
  onPick: (id: string) => void;
}) {
  const choices = useCopyChoices(inside);
  if (choices.error) return <Hint problem={errorMessage(choices.error)} />;
  if (!choices.data?.homes_label) return null;
  const { homes, homes_label: label } = choices.data;
  return (
    <Field label={label} hint={homes.length === 0 && "The server has none yet."}>
      <Select value={value} onChange={(e) => onPick(e.target.value)}>
        <option value="">Choose…</option>
        {homes.map(({ id, name, folder }) => (
          <option key={id} value={id}>
            {folder ? `${name} (${lastFolder(folder)})` : name}
          </option>
        ))}
      </Select>
    </Field>
  );
}

/** One menu per step the server offers, such as a program and then its projects. */
export function HomePicker({
  path,
  onChange,
}: {
  path: string[];
  onChange: (path: string[]) => void;
}) {
  return (
    <div className="grid grid-cols-3 gap-4">
      {[undefined, ...path].map((inside, step) => (
        <HomeSelect
          key={inside ?? "top"}
          inside={inside}
          value={path[step] ?? ""}
          onPick={(id) => onChange([...path.slice(0, step), ...(id ? [id] : [])])}
        />
      ))}
    </div>
  );
}
