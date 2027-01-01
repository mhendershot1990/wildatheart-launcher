import { useState } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import { errorMessage } from "@/api/client";
import { useCopyTargets, useSourceFolders, useStartOnServer } from "@/api/copies";
import { useCopyChoices, type CopyChoices, type TypeChoice } from "@/api/copyChoices";
import { Button } from "@/components/ui/Button";
import { Field, Select } from "@/components/ui/Field";
import { FolderTable, type RowGoal } from "./FolderTable";
import { HomePicker } from "./HomePicker";
import { lastFolder } from "./copyText";
import { useProxyOption } from "./ProxyOption";
import { PathBuilder } from "./PathBuilder";
import { EMPTY_ROW, filledIn, missingFields, pathOf, toCopy, type RowValues } from "./rows";
import type { ServerCopy, SourceFolders } from "../../../shared/copies";

interface FoldersProps {
  source: string;
  found: SourceFolders;
  home: string;
  choices: CopyChoices;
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
  /** Rows that used a path keep using it under its new name, or the standard one without. */
  const replacePath = (type: string, old: string, path: string | null) =>
    setValues((now) =>
      Object.fromEntries(
        Object.entries(now).map(([folder, row]) => [
          folder,
          row.type === type && row.path === old ? { ...row, path } : row,
        ]),
      ),
    );
  return { values, change, replacePath, selected, setSelected };
}

/** The window for making a path, opened from one folder's row. */
function usePathBuilder(
  { home, choices }: FoldersProps,
  { values, change, replacePath }: ReturnType<typeof useRows>,
) {
  const [open, setOpen] = useState<{ folder: string; isNew: boolean } | null>(null);
  const row = (open && values[open.folder]) ?? EMPTY_ROW;
  const type = choices.types.find(({ key }) => key === row.type);
  const onBuild = (folder: string, isNew: boolean) => setOpen({ folder, isNew });
  if (!open || !type) return { onBuild, builder: null };
  const path = open.isNew ? undefined : pathOf(type, row);
  const builder = (
    <PathBuilder
      home={home}
      type={type}
      source={lastFolder(open.folder)}
      fields={filledIn(type, open.folder, row)}
      path={path}
      onClose={() => setOpen(null)}
      onDone={(name) => {
        if (path?.name) replacePath(type.key, path.name, name);
        else change(open.folder, (now) => ({ ...now, path: name }));
        setOpen(null);
      }}
    />
  );
  return { onBuild, builder };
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

/** The storage the copies go on. It starts as where the files usually go. */
function CopyTo({
  choices: { location: usual, locations },
  value,
  onChange,
}: {
  choices: CopyChoices;
  value: string | null;
  onChange: (location: string | null) => void;
}) {
  const usualLabel = locations.find(({ key }) => key === usual)?.label;
  return (
    <div className="w-64">
      <Field label="Copy to">
        <Select value={value ?? ""} onChange={(e) => onChange(e.target.value || null)}>
          <option value="">{usualLabel ?? "Where each belongs"}</option>
          {locations
            .filter(({ key }) => key !== usual)
            .map(({ key, label }) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
        </Select>
      </Field>
    </div>
  );
}

function Folders(props: FoldersProps) {
  const { source, found, home, choices, onStarted } = props;
  const { types } = choices;
  const [location, setLocation] = useState<string | null>(null);
  const { rows, isSplit, setSplit } = useFolders(source, found);
  const table = useRows();
  const { values, change, selected, setSelected } = table;
  const { onBuild, builder } = usePathBuilder(props, table);
  const start = useStartOnServer();
  const typeOf = (folder: string) => types.find((type) => type.key === values[folder]?.type);
  const asks = rows.map((f) => toCopy(f, home, location, typeOf(f), values[f] ?? EMPTY_ROW));
  const proxies = useProxyOption(choices, [...new Set(rows.flatMap((f) => typeOf(f)?.key ?? []))]);
  const targets = useCopyTargets(asks);
  const goals = rows.map((folder, i) => {
    const type = typeOf(folder);
    const missing = type ? missingFields(type, folder, values[folder]) : [];
    return goalOf(type, missing, targets[i]);
  });
  const chosen = rows.filter(typeOf).length;
  const ready = asks.filter((ask, i): ask is ServerCopy => ask !== null && targets[i].isSuccess);
  const copy = () =>
    start.mutate(ready.map(proxies.addTo), { onSuccess: (jobs) => onStarted(jobs[0].jobId) });
  return (
    <>
      {builder}
      <CopyTo choices={choices} value={location} onChange={setLocation} />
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
          canEditPaths={choices.can_edit_paths}
          onSelect={setSelected}
          onType={(folder, type) => change(folder, (row) => ({ ...row, type, path: null }))}
          onPath={(folder, path) => change(folder, (row) => ({ ...row, path }))}
          onBuild={onBuild}
          onField={(folder, key, value) =>
            change(folder, (row) => ({ ...row, fields: { ...row.fields, [key]: value } }))
          }
        />
      </div>
      {proxies.option}
      <div className="flex items-center gap-3">
        <Button
          variant="primary"
          disabled={chosen === 0 || !proxies.isReady || ready.length < chosen || start.isPending}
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
  const choices = useCopyChoices(home).data;
  const found = useSourceFolders(source);
  return (
    <div className="flex flex-col gap-4">
      <HomePicker path={path} onChange={setPath} />
      {found.error && <p className="text-xs text-err">{errorMessage(found.error)}</p>}
      {found.isLoading && <p className="text-xs text-muted">Looking at the folders…</p>}
      {home && choices && choices.types.length > 0 && found.data && (
        <Folders
          key={source}
          source={source}
          found={found.data}
          home={home}
          choices={choices}
          onStarted={onStarted}
        />
      )}
    </div>
  );
}
