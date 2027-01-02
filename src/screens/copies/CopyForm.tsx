import { useState } from "react";
import { FolderOpen, Plus, X } from "lucide-react";
import { Link } from "react-router";
import { bridge, errorMessage } from "@/api/client";
import { useStartCopy } from "@/api/copies";
import { useServerReady } from "@/api/copyChoices";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { lastFolder } from "./copyText";
import { ServerCopyForm } from "./ServerCopyForm";

function Destination({ path, onRemove }: { path: string; onRemove: () => void }) {
  return (
    <li className="flex items-center gap-2 font-mono text-xs">
      <span className="truncate">{path}</span>
      <button
        type="button"
        aria-label={`Remove ${path}`}
        onClick={onRemove}
        className="text-faint hover:text-fg"
      >
        <X size={13} />
      </button>
    </li>
  );
}

function useCopyForm() {
  const [source, setSource] = useState("");
  const [name, setName] = useState("");
  const [folders, setFolders] = useState<string[]>([]);
  return {
    source,
    name,
    folders,
    setName,
    chooseSource: async () => {
      const folder = await bridge().shell.chooseFolder();
      if (!folder) return;
      setSource(folder);
      setName(lastFolder(folder));
    },
    addFolder: async () => {
      const folder = await bridge().shell.chooseFolder();
      if (folder) setFolders((now) => [...new Set([...now, folder])]);
    },
    removeFolder: (folder: string) => setFolders((now) => now.filter((f) => f !== folder)),
    /** The destinations stay: the next card usually goes to the same place. */
    clear: () => {
      setSource("");
      setName("");
    },
  };
}

type Form = ReturnType<typeof useCopyForm>;

function ServerCheckbox({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  const { ready, signedOut, problem } = useServerReady();
  return (
    <div className="flex items-center gap-3 text-xs">
      <label className="flex items-center gap-2 text-[13px]">
        <input
          type="checkbox"
          checked={on}
          disabled={!ready && !on}
          onChange={(e) => onChange(e.target.checked)}
        />
        Server Management
      </label>
      {signedOut && (
        <Link to="/sign-in" className="text-muted underline hover:text-fg">
          Sign in to use it
        </Link>
      )}
      {problem && <span className="text-err">{problem}</span>}
    </div>
  );
}

function CopyTo({ form, onStarted }: { form: Form; onStarted: (jobId: string) => void }) {
  const start = useStartCopy();
  const { source, name, folders } = form;
  const copy = () =>
    start.mutate(
      { source, name, destinations: folders },
      { onSuccess: (job) => onStarted(job.jobId) },
    );
  return (
    <>
      <Field label="Copy as" hint="The new folder's name">
        <Input value={name} onChange={(e) => form.setName(e.target.value)} />
      </Field>
      <div className="flex min-w-0 flex-col items-start gap-1.5">
        <span className="text-xs font-medium text-muted">To</span>
        <ul className="flex max-w-full flex-col gap-1 empty:hidden">
          {folders.map((folder) => (
            <Destination
              key={folder}
              path={`${folder}/${name || "…"}`}
              onRemove={() => form.removeFolder(folder)}
            />
          ))}
        </ul>
        <Button icon={<Plus size={14} />} onClick={() => void form.addFolder()}>
          {folders.length ? "Add another…" : "Choose a folder…"}
        </Button>
      </div>
      <Button
        variant="primary"
        className="mt-5"
        disabled={!source || !name.trim() || folders.length === 0 || start.isPending}
        onClick={copy}
      >
        {start.isPending ? "Checking…" : "Copy"}
      </Button>
      {start.error && (
        <p role="alert" className="col-span-full text-xs text-err">
          {errorMessage(start.error)}
        </p>
      )}
    </>
  );
}

export function CopyForm({ onStarted }: { onStarted: (jobId: string) => void }) {
  const form = useCopyForm();
  const [onServer, setOnServer] = useState(false);
  const { source } = form;
  const started = (jobId: string) => {
    form.clear();
    onStarted(jobId);
  };
  return (
    <section className="flex flex-col gap-4 border-b border-line bg-panel px-6 py-4">
      <div className="grid grid-cols-[1fr_14rem_1fr_auto] items-start gap-6">
        <div className="flex min-w-0 flex-col items-start gap-1.5">
          <span className="text-xs font-medium text-muted">From</span>
          <Button icon={<FolderOpen size={14} />} onClick={() => void form.chooseSource()}>
            Choose a card or folder…
          </Button>
          <span className="max-w-full truncate font-mono text-xs">{source}</span>
        </div>
        {!onServer && <CopyTo form={form} onStarted={started} />}
      </div>
      <ServerCheckbox on={onServer} onChange={setOnServer} />
      {onServer && <ServerCopyForm source={source} onStarted={started} />}
    </section>
  );
}
