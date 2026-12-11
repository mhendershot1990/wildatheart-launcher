import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { KeyRound } from "lucide-react";
import { bridge, errorMessage } from "@/api/client";
import { useBridgeAction, useChangePassword } from "@/api/mutations";
import { usePresets } from "@/api/queries";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { QueryState } from "@/components/ui/QueryState";
import { Dot } from "@/components/ui/StatusPill";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { useSession } from "@/state/session";
import { ConnectionFields } from "../login/ConnectionFields";
import { Section, SettingInput, SettingToggle } from "./fields";

export function ServerSettings() {
  return (
    <Section
      title="Pipeline server"
      body="Where this workstation sends offloads, issues and proxy requests. Changes apply immediately."
    >
      <ConnectionFields />
    </Section>
  );
}

function PasswordModal({ onClose }: { onClose: () => void }) {
  const change = useChangePassword();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  return (
    <Modal
      title="Change password"
      onClose={onClose}
      footer={
        <Button
          variant="primary"
          disabled={!current || !next}
          onClick={() => change.mutate({ current, next }, { onSuccess: onClose })}
        >
          Change password
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Current password">
          <Input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} />
        </Field>
        <Field label="New password">
          <Input type="password" value={next} onChange={(e) => setNext(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

export function AccountSettings() {
  const { info, signOut } = useSession();
  const [changing, setChanging] = useState(false);
  return (
    <Section title="Account" body="Your session token is kept in the macOS Keychain.">
      <Field label="Signed in as">
        <Input readOnly value={info ? `${info.user.display_name} (${info.user.username})` : ""} />
      </Field>
      <Field label="Role">
        <Input readOnly value={info?.user.role ?? ""} />
      </Field>
      <div className="flex gap-2">
        <Button onClick={() => setChanging(true)}>Change password</Button>
        <Button variant="danger" onClick={() => void signOut()}>
          Sign out
        </Button>
      </div>
      {changing && <PasswordModal onClose={() => setChanging(false)} />}
    </Section>
  );
}

export function PathSettings() {
  return (
    <Section
      title="Storage paths"
      body="How this machine reaches the NAS and where shuttle copies go."
    >
      <SettingInput
        name="nasMountPath"
        label="NAS mount"
        hint="Project root paths are resolved under this mount."
        folder
      />
      <SettingInput
        name="shuttleTemplate"
        label="Shuttle folder template"
        hint="Tokens: {project_code} {day:02} {camera} {roll}"
      />
    </Section>
  );
}

function HookKeyModal({ onClose }: { onClose: () => void }) {
  const run = useBridgeAction();
  const [key, setKey] = useState("");
  return (
    <Modal
      title="OffShoot hook key"
      onClose={onClose}
      footer={
        <Button
          variant="primary"
          disabled={!key.startsWith("wah_")}
          onClick={run(() => bridge().offshoot.setHookKey(key).then(onClose), "Hook key saved")}
        >
          Save to Keychain
        </Button>
      }
    >
      <Field
        label="API key"
        hint="An offshoot_hook key bound to this workstation, created in the server admin UI."
      >
        <Input
          type="password"
          className="font-mono"
          value={key}
          onChange={(e) => setKey(e.target.value)}
          placeholder="wah_…"
        />
      </Field>
    </Modal>
  );
}

export function OffShootSettings() {
  const run = useBridgeAction();
  const [settingKey, setSettingKey] = useState(false);
  const status = useQuery({
    queryKey: ["offshoot-status"],
    queryFn: () => bridge().offshoot.status(),
    retry: false,
  });
  return (
    <Section
      title="OffShoot"
      body="Event scripts report transfer progress to the server using this workstation's hook key."
    >
      <div className="flex items-center gap-2 text-xs">
        {status.isError ? (
          <>
            <Dot tone="idle" /> {errorMessage(status.error)}
          </>
        ) : (
          <>
            <Dot tone={status.data?.installed ? "ok" : "warn"} />{" "}
            {status.data?.installed
              ? `OffShoot ${status.data.version ?? ""} detected`
              : "Checking…"}
          </>
        )}
      </div>
      <div className="flex gap-2">
        <Button icon={<KeyRound size={14} />} onClick={() => setSettingKey(true)}>
          Set hook key…
        </Button>
        <Button onClick={run(() => bridge().offshoot.installHooks(), "Hook scripts installed")}>
          Install hook scripts
        </Button>
      </div>
      {settingKey && <HookKeyModal onClose={() => setSettingKey(false)} />}
    </Section>
  );
}

function PresetTable() {
  const presets = usePresets();
  return (
    <QueryState query={presets}>
      {(rows) => (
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
              {rows.map((p) => (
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
      )}
    </QueryState>
  );
}

export function ResolveSettings() {
  return (
    <>
      <Section title="DaVinci Resolve" body="Used for headless proxy renders on this machine.">
        <SettingInput name="resolveAppPath" label="Resolve Studio" />
        <SettingToggle name="useAsRenderNode" label="Use this workstation as a render node" />
      </Section>
      <Section title="Proxy presets" body="Managed by admins on the server. Read-only here.">
        <PresetTable />
      </Section>
    </>
  );
}
