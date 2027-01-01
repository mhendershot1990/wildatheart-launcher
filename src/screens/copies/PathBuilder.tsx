import { useDeferredValue, useRef, useState } from "react";
import { errorMessage } from "@/api/client";
import {
  useDeletePath,
  usePathPreview,
  useSavePath,
  type PathChoice,
  type SaveChoice,
  type TypeChoice,
  type Variable,
} from "@/api/copyChoices";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { lastFolder } from "./copyText";
import type { ServerCopy } from "../../../shared/copies";

interface Props {
  home: string;
  /** Where the home is; every path starts inside it. */
  homeFolder: string | null;
  type: TypeChoice;
  /** The name of the folder it is made for. */
  source: string;
  /** What was filled in for the row it is made from, for the preview. */
  fields: ServerCopy["fields"];
  /** The path to change; without one, a new path is made. */
  path?: PathChoice;
  saveOn: SaveChoice[];
  /** Its name, or null once it is deleted. */
  onDone: (name: string | null) => void;
  onClose: () => void;
}

/** Puts a variable where the cursor is. */
function FolderInput({
  homeFolder,
  folder,
  variables,
  onChange,
}: {
  homeFolder: string | null;
  folder: string;
  variables: Variable[];
  onChange: (folder: string) => void;
}) {
  const box = useRef<HTMLInputElement>(null);
  const insert = (token: string) => {
    const at = box.current?.selectionStart ?? folder.length;
    const end = box.current?.selectionEnd ?? at;
    onChange(`${folder.slice(0, at)}{${token}}${folder.slice(end)}`);
    box.current?.focus();
  };
  return (
    <div className="flex flex-col gap-2">
      <Field
        label={homeFolder ? `Folder inside ${lastFolder(homeFolder)}` : "Folder"}
        hint="Use / between folders. {camera?} with a ? may be left blank."
      >
        <Input
          ref={box}
          className="font-mono"
          value={folder}
          onChange={(e) => onChange(e.target.value)}
        />
      </Field>
      <div className="flex flex-wrap gap-1.5">
        {variables.map(({ token, label }) => (
          <Button key={token} size="sm" onClick={() => insert(token)}>
            {label}
          </Button>
        ))}
      </div>
    </div>
  );
}

function SaveOn({
  choices,
  value,
  onChange,
}: {
  choices: SaveChoice[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <Field label="Save it for">
      <Select value={value} onChange={(e) => onChange(e.target.value)}>
        {choices.map(({ id, name, label }) => (
          <option key={id} value={id}>
            {label}: {name}
          </option>
        ))}
      </Select>
    </Field>
  );
}

/** Where the path would put files, or what is wrong with it. */
function Result({
  homeFolder,
  folder = "",
  error,
}: {
  homeFolder: string | null;
  folder?: string;
  error: Error | null;
}) {
  if (error) {
    return (
      <p role="alert" className="min-h-8 text-xs text-err">
        {errorMessage(error)}
      </p>
    );
  }
  const start = homeFolder && folder.startsWith(`${homeFolder}/`) ? `${homeFolder}/` : "";
  return (
    <div className="flex min-h-12 flex-col gap-1.5">
      <span className="text-xs font-medium text-muted">Files go to</span>
      <p className="font-mono text-xs break-all">
        <span className="text-faint">{start}</span>
        {folder.slice(start.length)}
      </p>
    </div>
  );
}

/** What is being typed, and what the server makes of it. */
function useDraft({ home, type, source, fields, path, saveOn }: Props) {
  const start = path ?? { ...type.paths[0], saved_on: saveOn[0].id };
  const [name, setName] = useState(start.name ?? "");
  const [folder, setFolder] = useState(start.folder);
  const [holder, setHolder] = useState(start.saved_on!);
  const asked = useDeferredValue(folder);
  const preview = usePathPreview({ type: type.key, belongs_to: home, fields, folder: asked });
  const goal = preview.data?.shared ? `${preview.data.folder}/${source}` : preview.data?.folder;
  return { name, setName, folder, setFolder, holder, setHolder, preview, goal };
}

function DeleteButton({ type, path, onDone }: Props & { path: PathChoice }) {
  const remove = useDeletePath();
  const name = path.name!;
  const ask = () => {
    if (!window.confirm(`Delete the path ${name}? Files already there stay.`)) return;
    remove.mutate(
      { holder: path.saved_on!, type: type.key, name },
      { onSuccess: () => onDone(null) },
    );
  };
  return (
    <Button variant="danger" className="mr-auto" onClick={ask}>
      {remove.error ? errorMessage(remove.error) : "Delete"}
    </Button>
  );
}

/** Makes or changes a path for one type, and shows where it would put the files. */
export function PathBuilder(props: Props) {
  const { homeFolder, type, path, saveOn, onDone, onClose } = props;
  const { name, setName, folder, setFolder, holder, setHolder, preview, goal } = useDraft(props);
  const save = useSavePath();
  const onSave = () => {
    const body = { type: type.key, name: name.trim(), folder, replaces: path?.name ?? null };
    save.mutate({ holder, body }, { onSuccess: () => onDone(body.name) });
  };
  const canSave = name.trim() !== "" && preview.isSuccess && !save.isPending;
  return (
    <Modal
      title={path ? `Change ${path.name}` : `New path for ${type.label}`}
      onClose={onClose}
      footer={
        <>
          {path && <DeleteButton {...props} path={path} />}
          <Button variant="primary" disabled={!canSave} onClick={onSave}>
            Save
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Name">
          <Input value={name} maxLength={64} onChange={(e) => setName(e.target.value)} />
        </Field>
        <FolderInput
          homeFolder={homeFolder}
          folder={folder}
          variables={type.variables}
          onChange={setFolder}
        />
        {!path && <SaveOn choices={saveOn} value={holder} onChange={setHolder} />}
        <Result homeFolder={homeFolder} folder={goal} error={save.error ?? preview.error} />
      </div>
    </Modal>
  );
}
