import { useState, type FormEvent } from "react";
import { KeyRound } from "lucide-react";
import { Link } from "react-router";
import { errorMessage } from "@/api/client";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { useSession } from "@/state/session";
import { ConnectionFields } from "./login/ConnectionFields";

export function AuthCard({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <div className="drag flex h-full items-center justify-center bg-bg">
      <div className="no-drag w-[400px] rounded-xl border border-line bg-panel p-7 shadow-2xl">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-lg bg-accent/15 text-accent">
            <KeyRound size={18} />
          </div>
          <div>
            <h1 className="text-base font-semibold">{title}</h1>
            <p className="text-xs text-muted">{subtitle}</p>
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Login() {
  const { signIn, notice } = useSession();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await signIn(username.trim().toLowerCase(), password);
    } catch (err) {
      setError(errorMessage(err));
      setPassword("");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthCard title="Wild at Heart Launcher" subtitle="Sign in to the pipeline server">
      <form className="flex flex-col gap-4" onSubmit={(e) => void submit(e)}>
        {notice && <p className="rounded-md bg-warn/10 px-3 py-2 text-xs text-warn">{notice}</p>}
        <Field label="Username">
          <Input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoFocus
            autoComplete="username"
          />
        </Field>
        <Field label="Password">
          <Input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
          />
        </Field>
        {error && <p className="text-xs text-err">{error}</p>}
        <Button
          variant="primary"
          type="submit"
          className="mt-1 h-9"
          disabled={busy || !username || !password}
        >
          {busy ? "Signing in…" : "Sign in"}
        </Button>
        <ConnectionFields />
        <Link to="/copy" className="text-center text-xs text-muted underline hover:text-fg">
          Copy without a server
        </Link>
      </form>
    </AuthCard>
  );
}
