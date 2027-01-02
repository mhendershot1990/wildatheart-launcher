import { useState } from "react";
import { Link } from "react-router";
import { useChangePassword } from "@/api/mutations";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { useSession } from "@/state/session";
import { Section } from "./fields";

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

export function Account() {
  const { info, signOut } = useSession();
  const [changing, setChanging] = useState(false);
  if (!info) {
    return (
      <Section title="Account" body="Only needed for Server Management.">
        <Link to="/sign-in" className="text-[13px] underline">
          Sign in
        </Link>
      </Section>
    );
  }
  const { display_name, username, role } = info.user;
  return (
    <Section title="Account">
      <p className="text-[13px]">
        {display_name}{" "}
        <span className="text-muted">
          ({username}, {role})
        </span>
      </p>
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
