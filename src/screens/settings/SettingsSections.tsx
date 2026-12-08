import { useState } from "react";
import { CheckCircle2, FolderOpen, KeyRound } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select, Toggle } from "@/components/ui/Field";
import { Dot } from "@/components/ui/StatusPill";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { useNotWired } from "@/components/ui/Toast";
import { proxyPresets } from "@/mock/media";
import { useSession } from "@/state/session";

export function Section({
  title,
  body,
  children,
}: {
  title: string;
  body?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="grid grid-cols-[220px_1fr] gap-8 border-b border-line py-6 last:border-0">
      <div>
        <h3 className="text-[13px] font-semibold">{title}</h3>
        {body && <p className="mt-1 text-xs text-muted">{body}</p>}
      </div>
      <div className="flex max-w-xl flex-col gap-4">{children}</div>
    </section>
  );
}

export function ServerSettings() {
  const notWired = useNotWired();
  return (
    <>
      <Section
        title="Pipeline server"
        body="Where the launcher sends offloads, issues and proxy requests."
      >
        <Field label="Server URL">
          <Input className="font-mono" defaultValue="https://wah-db.local" />
        </Field>
        <div className="flex items-center gap-4 text-xs text-muted">
          <span className="flex items-center gap-1.5">
            <Dot tone="ok" /> Connected · v0.1.0 · schema 0007
          </span>
          <span className="flex items-center gap-1.5">
            <CheckCircle2 size={13} className="text-ok" /> Certificate trusted
          </span>
        </div>
        <div>
          <Button onClick={notWired("Test connection")}>Test connection</Button>
        </div>
      </Section>
      <Section
        title="This workstation"
        body="Registered in the server admin UI. Sent as X-WAH-Workstation."
      >
        <Field label="Workstation ID">
          <Input className="font-mono" defaultValue="0193a7c2-5e1f-7b0a-9d3e-1c4f8a2b6d90" />
        </Field>
        <Field label="Display name">
          <Input defaultValue="DIT-CART-01" />
        </Field>
      </Section>
    </>
  );
}

export function AccountSettings() {
  const { user, signOut } = useSession();
  const notWired = useNotWired();
  return (
    <Section title="Account" body="Your session token is stored in the macOS Keychain.">
      <Field label="Signed in as">
        <Input readOnly value={`${user?.display_name} (${user?.username})`} />
      </Field>
      <Field label="Role">
        <Input readOnly value={user?.role ?? ""} />
      </Field>
      <div className="flex gap-2">
        <Button onClick={notWired("Change password")}>Change password</Button>
        <Button variant="danger" onClick={signOut}>
          Sign out
        </Button>
      </div>
    </Section>
  );
}

function PathField({ label, value, hint }: { label: string; value: string; hint?: string }) {
  const notWired = useNotWired();
  return (
    <Field label={label} hint={hint}>
      <div className="flex gap-2">
        <Input className="font-mono" defaultValue={value} />
        <Button icon={<FolderOpen size={14} />} onClick={notWired("Choose folder")}>
          Choose…
        </Button>
      </div>
    </Field>
  );
}

export function PathSettings() {
  return (
    <Section
      title="Storage paths"
      body="How this machine reaches the NAS and where shuttle copies go."
    >
      <PathField
        label="NAS mount"
        value="/Volumes/WAH-RAID"
        hint="Project root paths are resolved under this mount."
      />
      <PathField label="Shuttle folder template" value="{project_code}/D{day:02}/{camera}/{roll}" />
      <PathField
        label="OffShoot event spool"
        value="~/Library/Application Support/WAH Launcher/spool"
      />
    </Section>
  );
}

export function OffShootSettings() {
  const notWired = useNotWired();
  return (
    <Section
      title="OffShoot"
      body="Event scripts report transfer progress to the server using this workstation's hook key."
    >
      <div className="flex items-center gap-2 text-xs">
        <Dot tone="ok" /> OffShoot Pro 26.1 detected
      </div>
      <div className="flex items-center gap-2 text-xs">
        <KeyRound size={13} className="text-ok" /> Hook key stored in Keychain (wah_k3f9…)
      </div>
      <div className="flex gap-2">
        <Button onClick={notWired("Set hook key")}>Replace hook key…</Button>
        <Button onClick={notWired("Install hook scripts")}>Install hook scripts</Button>
      </div>
      <Field label="Verification">
        <Select defaultValue="source_dest">
          <option value="source_dest">Source + destination (xxHash64)</option>
          <option value="dest">Destination only</option>
        </Select>
      </Field>
    </Section>
  );
}

export function ResolveSettings() {
  const [renderNode, setRenderNode] = useState(true);
  return (
    <>
      <Section title="DaVinci Resolve" body="Used for headless proxy renders on this machine.">
        <PathField
          label="Resolve Studio"
          value="/Applications/DaVinci Resolve/DaVinci Resolve.app"
        />
        <Toggle
          checked={renderNode}
          onChange={setRenderNode}
          label="Use this workstation as a render node"
        />
        <Field label="Max concurrent jobs">
          <Input type="number" defaultValue={1} min={1} max={4} />
        </Field>
      </Section>
      <Section title="Proxy presets" body="Managed by admins on the server. Read-only here.">
        <div className="rounded-md border border-line">
          <Table>
            <thead>
              <tr>
                <Th>Name</Th>
                <Th>Codec</Th>
                <Th>Size</Th>
                <Th>Resolve preset</Th>
              </tr>
            </thead>
            <tbody>
              {proxyPresets.map((p) => (
                <Tr key={p.uuid}>
                  <Td>
                    {p.name}
                    {p.is_default && (
                      <span className="ml-1.5 text-[10px] text-accent">default</span>
                    )}
                  </Td>
                  <Td className="text-muted">{p.codec}</Td>
                  <Td className="tabular-nums text-muted">
                    {p.width}×{p.height}
                  </Td>
                  <Td className="font-mono text-[11px] text-muted">{p.resolve_render_preset}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        </div>
      </Section>
    </>
  );
}
