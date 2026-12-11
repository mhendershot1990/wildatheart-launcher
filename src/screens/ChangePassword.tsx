import { useState, type FormEvent } from "react";
import { useChangePassword } from "@/api/mutations";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { useSession } from "@/state/session";
import { AuthCard } from "./Login";

/** Shown when the server sets must_change_password (first login, admin reset). */
export function ChangePassword() {
  const { passwordChanged, signOut } = useSession();
  const change = useChangePassword();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const mismatch = confirm.length > 0 && next !== confirm;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    change.mutate({ current, next }, { onSuccess: passwordChanged });
  };

  return (
    <AuthCard
      title="Choose a new password"
      subtitle="Your password must be changed before you continue."
    >
      <form className="flex flex-col gap-4" onSubmit={submit}>
        <Field label="Current password">
          <Input
            type="password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            autoFocus
          />
        </Field>
        <Field label="New password">
          <Input
            type="password"
            value={next}
            onChange={(e) => setNext(e.target.value)}
            autoComplete="new-password"
          />
        </Field>
        <Field label="Confirm new password" hint={mismatch ? "Passwords don't match." : undefined}>
          <Input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </Field>
        <div className="flex gap-2">
          <Button variant="ghost" onClick={() => void signOut()}>
            Sign out
          </Button>
          <Button
            variant="primary"
            type="submit"
            className="flex-1"
            disabled={!current || !next || next !== confirm || change.isPending}
          >
            Change password
          </Button>
        </div>
      </form>
    </AuthCard>
  );
}
