import type { Option } from "./Pick";
import { Pick } from "./Pick";
import type { PathOption } from "./setup";

// One or more paths, each on another location: one copy job writes a file to a location once.

const MAX_PATHS = 8;

/** Paths on a location that none of the other picks use. */
function freePaths(paths: PathOption[], others: string[]): Option[] {
  const taken = new Set(paths.filter((p) => others.includes(p.key)).map((p) => p.location));
  return paths
    .filter((p) => !taken.has(p.location))
    .map(({ key, label }) => ({ value: key, label }));
}

export function PathsPick(props: {
  label: string;
  empty: string;
  value: string[];
  paths: PathOption[];
  /** More choices for the first pick. */
  extra?: Option[];
  onChange: (value: string[]) => void;
}) {
  const { label, value, paths, extra = [], onChange } = props;
  const isPath = paths.some((p) => p.key === value[0]);
  const more = isPath && value.length < MAX_PATHS && freePaths(paths, value).length > 0;
  const slots = value.length === 0 || more ? [...value, ""] : value;
  return (
    <div className="flex min-w-0 flex-col gap-1">
      {slots.map((key, i) => {
        const others = value.filter((_, at) => at !== i);
        const set = (next: string) =>
          onChange([...value.slice(0, i), next, ...value.slice(i + 1)].filter(Boolean));
        return (
          <Pick
            key={i}
            label={i === 0 ? label : `${label} (${i + 1})`}
            empty={i === 0 ? props.empty : key ? "Remove" : "Also to…"}
            value={key}
            options={[...freePaths(paths, others), ...(i === 0 ? extra : [])]}
            onChange={set}
          />
        );
      })}
    </div>
  );
}
