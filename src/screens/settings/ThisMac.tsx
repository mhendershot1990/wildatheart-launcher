import { useState } from "react";
import { FolderOpen } from "lucide-react";
import { bridge } from "@/api/client";
import { useStorageRoots } from "@/api/queries";
import { useConnectedFolders, useRenameThisMac, useSetFolder, useThisMac } from "@/api/thisMac";
import type { StorageRoot, Workstation } from "@/api/types";
import { Button } from "@/components/ui/Button";
import { Dot } from "@/components/ui/Dot";
import { Field, Input } from "@/components/ui/Field";
import { useSession } from "@/state/session";
import { Section } from "./fields";

function NameField({ mac }: { mac: Workstation }) {
  const rename = useRenameThisMac();
  const [name, setName] = useState(mac.display_name);
  const save = () => {
    const next = name.trim();
    if (!next) setName(mac.display_name);
    else if (next !== mac.display_name) rename.mutate(next);
  };
  return (
    <Field label="Name">
      <Input value={name} onChange={(e) => setName(e.target.value)} onBlur={save} />
    </Field>
  );
}

interface FolderProps {
  location: StorageRoot;
  folder: string | undefined;
  /** Undefined while checking. */
  connected: boolean | undefined;
}

function FolderRow({ location, folder, connected }: FolderProps) {
  const set = useSetFolder();
  const choose = async () => {
    const picked = await bridge().shell.chooseFolder(folder);
    if (picked) set.mutate({ location: location.key, folder: picked });
  };
  return (
    <div role="group" aria-label={location.label} className="flex items-center gap-3">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 text-[13px]">
          {location.label}
          {folder && connected !== undefined && (
            <span className="flex items-center gap-1.5 text-[11px] text-muted">
              <Dot tone={connected ? "ok" : "warn"} />
              {connected ? "Connected" : "Not connected"}
            </span>
          )}
        </div>
        <div className="truncate font-mono text-[11px] text-faint">{folder ?? "Not set"}</div>
      </div>
      {folder && (
        <Button
          size="sm"
          variant="ghost"
          onClick={() => set.mutate({ location: location.key, folder: null })}
        >
          Clear
        </Button>
      )}
      <Button size="sm" icon={<FolderOpen size={13} />} onClick={() => void choose()}>
        Choose…
      </Button>
    </div>
  );
}

function Folders({ mac }: { mac: Workstation }) {
  const locations = useStorageRoots().data ?? [];
  const connected = useConnectedFolders(mac.mounts.map((m) => m.mount_path)).data;
  return locations.map((location) => {
    const folder = mac.mounts.find((m) => m.storage_root_key === location.key)?.mount_path;
    return (
      <FolderRow
        key={location.key}
        location={location}
        folder={folder}
        connected={connected && folder ? connected.includes(folder) : undefined}
      />
    );
  });
}

/** This Mac's name and folders, the same ones the Resolve plugin shows. */
export function ThisMac() {
  const { status, info } = useSession();
  const signedIn = status === "signed-in";
  const mac = useThisMac();
  const viewer = info?.user.role === "viewer";
  if (!mac.data) {
    if (signedIn && mac.isPending) return null;
    return (
      <Section title="This Mac">
        <p className="text-xs text-muted">
          {viewer
            ? "Viewers can't set up a Mac. Ask an admin for the editor role."
            : "This Mac adds itself when you sign in and the server can be reached."}
        </p>
      </Section>
    );
  }
  return (
    <fieldset disabled={viewer} className="min-w-0 border-b border-line">
      <Section title="This Mac" body="What this Mac is called on the server.">
        <NameField key={mac.data.display_name} mac={mac.data} />
      </Section>
      <Section
        title="Folders"
        body="Where this Mac finds each location. Leave out any this Mac doesn't use."
      >
        <Folders mac={mac.data} />
      </Section>
    </fieldset>
  );
}
