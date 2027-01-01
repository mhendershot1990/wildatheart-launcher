import { useState } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import { errorMessage } from "@/api/client";
import { useCopyTargets, useSourceFolders, useStartOnServer } from "@/api/copies";
import { useCopyChoices, type TypeChoice } from "@/api/copyChoices";
import { Button } from "@/components/ui/Button";
import { FolderTable, type RowGoal } from "./FolderTable";
import { HomePicker } from "./HomePicker";
import { EMPTY_ROW, missingFields, toCopy, type RowValues } from "./rows";
import type { ServerCopy, SourceFolders } from "../../../shared/copies";

interface FoldersProps {
  source: string;
  found: SourceFolders;
  home: string;
  types: TypeChoice[];
  onStarted: (jobId: string) => void;
}

/** What was chosen per folder. A change to a selected folder changes every selected one. */
function useRows() {
  const [values, setValues] = useState<Record<string, RowValues>>({});
  const [selected, setSelected] = useState<string[]>([]);
  const change = (folder: string, edit: (row: RowValues) => RowValues) => {
    const folders = selected.includes(folder) ? selected : [folder];
    setValues((now) => ({
      ...now,
      ...Object.fromEntries(folders.map((f) => [f, edit(now[f] ?? EMPTY_ROW)])),
    }));
  };
  return { values, change, selected, setSelected };
}

function goalOf(
  type: TypeChoice | undefined,
  missing: string[],
  target: UseQueryResult<string>,
): RowGoal {
  if (!type) return { text: "Won't be copied" };
  if (missing.length > 0) return { text: `Fill in: ${missing.join(", ")}` };
  if (target.error) return { text: errorMessage(target.error), isProblem: true };
  return { text: target.data ?? "…" };
}

/** Rows start as one per folder, or one for a camera card; the person can switch. */
function useFolders(source: string, { isCard, folders }: SourceFolders) {
  const [isSplit, setSplit] = useState(!isCard && folders.length > 0);
  return { rows: isSplit ? folders : [source], isSplit, setSplit };
}

function SplitChoice({
  found,
  isSplit,
  onSplit,
}: {
  found: SourceFolders;
  isSplit: boolean;
  onSplit: (split: boolean) => void;
}) {
  if (found.folders.length === 0) return null;
  return (
    <div className="flex items-center gap-3 text-xs text-muted">
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={isSplit} onChange={(e) => onSplit(e.target.checked)} />
        One row per folder
      </label>
      {isSplit && found.looseFiles > 0 && (
        <span className="text-warn">
          {found.looseFiles} files aren&apos;t in a folder and won&apos;t be copied.
        </span>
      )}
    </div>
  );
}

function Folders({ source, found, home, types, onStarted }: FoldersProps) {
  const { rows, isSplit, setSplit } = useFolders(source, found);
  const { values, change, selected, setSelected } = useRows();
  const start = useStartOnServer();
  const typeOf = (folder: string) => types.find((type) => type.key === values[folder]?.type);
  const asks = rows.map((f) => toCopy(f, home, typeOf(f), values[f] ?? EMPTY_ROW));
  const targets = useCopyTargets(asks);
  const goals = rows.map((folder, i) => {
    const type = typeOf(folder);
    const missing = type ? missingFields(type, folder, values[folder]) : [];
    return goalOf(type, missing, targets[i]);
  });
  const chosen = rows.filter(typeOf).length;
  const ready = asks.filter((ask, i): ask is ServerCopy => ask !== null && targets[i].isSuccess);
  const copy = () => start.mutate(ready, { onSuccess: (jobs) => onStarted(jobs[0].jobId) });
  return (
    <>
      <SplitChoice
        found={found}
        isSplit={isSplit}
        onSplit={(split) => {
          setSplit(split);
          setSelected([]);
        }}
      />
      <div className="max-h-72 overflow-y-auto">
        <FolderTable
          folders={rows}
          types={types}
          values={values}
          goals={goals}
          selected={selected}
          onSelect={setSelected}
          onType={(folder, type) => change(folder, (row) => ({ ...row, type }))}
          onField={(folder, key, value) =>
            change(folder, (row) => ({ ...row, fields: { ...row.fields, [key]: value } }))
          }
        />
      </div>
      <div className="flex items-center gap-3">
        <Button
          variant="primary"
          disabled={chosen === 0 || ready.length < chosen || start.isPending}
          onClick={copy}
        >
          {start.isPending ? "Checking…" : `Copy ${chosen} of ${rows.length}`}
        </Button>
        {rows.length > 1 && (
          <span className="text-xs text-faint">
            Click several folder names to fill them in together.
          </span>
        )}
        {start.error && (
          <p role="alert" className="text-xs text-err">
            {errorMessage(start.error)}
          </p>
        )}
      </div>
    </>
  );
}

/** Copy where the server says, and register the clips there (dev-docs/19 Server Management). */
export function ServerCopyForm({
  source,
  onStarted,
}: {
  source: string;
  onStarted: (jobId: string) => void;
}) {
  const [path, setPath] = useState<string[]>([]);
  const home = path.at(-1);
  const types = useCopyChoices(home).data?.types ?? [];
  const found = useSourceFolders(source);
  return (
    <div className="flex flex-col gap-4">
      <HomePicker path={path} onChange={setPath} />
      {found.error && <p className="text-xs text-err">{errorMessage(found.error)}</p>}
      {found.isLoading && <p className="text-xs text-muted">Looking at the folders…</p>}
      {home && types.length > 0 && found.data && (
        <Folders
          key={source}
          source={source}
          found={found.data}
          home={home}
          types={types}
          onStarted={onStarted}
        />
      )}
    </div>
  );
}
