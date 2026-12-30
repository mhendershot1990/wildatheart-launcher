import { useState } from "react";
import { useSearchParams } from "react-router";
import { FolderOpen, Laptop } from "lucide-react";
import { bridge } from "@/api/client";
import { useStorageRoots } from "@/api/queries";
import { useResolveReadiness } from "@/api/useResolveReadiness";
import type { Workstation } from "@/api/resolveTypes";
import { useConnectedFolders, useSetFolder, useThisMac, useUpdateThisMac } from "@/api/thisMac";
import type { StorageRoot } from "@/api/types";
import { Button } from "@/components/ui/Button";
import { Field, Input, Toggle } from "@/components/ui/Field";
import { MoreOptions } from "@/components/ui/MoreOptions";
import { EmptyState } from "@/components/ui/Panel";
import { Dot } from "@/components/ui/StatusPill";
import { useSession } from "@/state/session";
import { CopyEngineSettings } from "./CopyEngineSettings";
import { Section, SettingInput } from "./fields";
import { ResolveChecks } from "./ResolveChecks";

/** Roles that can offload may set up the Mac they work on (server: workstation.own). */
const OWNERS = new Set(["admin", "producer", "assistant"]);

function NameField({ mac }: { mac: Workstation }) {
  const update = useUpdateThisMac();
  const [name, setName] = useState(mac.display_name);
  const save = () => {
    const next = name.trim();
    if (!next) setName(mac.display_name);
    else if (next !== mac.display_name) update.mutate({ display_name: next });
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

/** Whether Resolve is ready, in one line; the checks are under More options. */
function ResolveLine() {
  const { readiness } = useResolveReadiness();
  if (!readiness) return null;
  return (
    <p className="flex items-center gap-1.5 text-xs text-muted">
      <Dot tone={readiness.tone} />
      {readiness.summary}
    </p>
  );
}

function MacForm({ mac }: { mac: Workstation }) {
  const update = useUpdateThisMac();
  const owner = OWNERS.has(useSession().info?.user.role ?? "");
  return (
    <fieldset disabled={!owner} className="min-w-0">
      {!owner && (
        <p className="pt-6 text-xs text-muted">Only people who can offload can change this.</p>
      )}
      <Section title="This Mac" body="What this Mac is called on the server and in job lists.">
        <NameField key={mac.display_name} mac={mac} />
      </Section>
      <Section
        title="Folders"
        body="Where this Mac finds each location. Leave out any this Mac doesn't use."
      >
        <Folders mac={mac} />
      </Section>
      <Section title="Resolve" body="Needs DaVinci Resolve Studio on this Mac.">
        <Toggle
          label="Can run Resolve jobs"
          checked={mac.is_render_node}
          onChange={(on) => update.mutate({ is_render_node: on })}
        />
        {mac.is_render_node && <ResolveLine />}
      </Section>
    </fieldset>
  );
}

function MacSetup() {
  const mac = useThisMac();
  if (mac.isPending) return null;
  if (mac.data) return <MacForm mac={mac.data} />;
  return (
    <EmptyState
      icon={<Laptop size={28} />}
      title="This Mac isn't set up yet"
      body="It adds itself when someone who can offload signs in and the server can be reached."
    />
  );
}

export function ThisMac() {
  // The title bar's Resolve dot opens the checks directly.
  const [params] = useSearchParams();
  return (
    <>
      <MacSetup />
      <div className="py-6">
        <MoreOptions forceOpen={params.has("more")}>
          <Section title="DaVinci Resolve" body="What this Mac needs to run Resolve jobs.">
            <ResolveChecks />
            <SettingInput name="resolveAppPath" label="Resolve Studio app" />
          </Section>
          <CopyEngineSettings />
        </MoreOptions>
      </div>
    </>
  );
}
