import { useState } from "react";
import { useChangePassword } from "@/api/mutations";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { useSession } from "@/state/session";
import { ConnectionFields } from "../login/ConnectionFields";
import { Section, SettingInput } from "./fields";

export function ServerSettings() {
  return (
    <Section
      title="Pipeline server"
      body="Where this workstation sends offloads, issues and Resolve jobs. Changes apply immediately."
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
