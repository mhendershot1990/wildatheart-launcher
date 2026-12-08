import { useState } from "react";
import { KeyRound, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { Dot } from "@/components/ui/StatusPill";
import { useSession } from "@/state/session";

export function Login() {
  const { signIn } = useSession();
  const [username, setUsername] = useState("dit.sam");
  const [password, setPassword] = useState("");

  return (
    <div className="drag flex h-full items-center justify-center bg-bg">
      <form
        className="no-drag w-[380px] rounded-xl border border-line bg-panel p-7 shadow-2xl"
        onSubmit={(e) => {
          e.preventDefault();
          signIn();
        }}
      >
        <div className="mb-6 flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-lg bg-accent/15 text-accent">
            <KeyRound size={18} />
          </div>
          <div>
            <h1 className="text-base font-semibold">Wild at Heart Launcher</h1>
            <p className="text-xs text-muted">Sign in to the pipeline server</p>
          </div>
        </div>
        <div className="flex flex-col gap-4">
          <Field label="Username">
            <Input value={username} onChange={(e) => setUsername(e.target.value)} autoFocus />
          </Field>
          <Field label="Password">
            <Input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
            />
          </Field>
          <Button variant="primary" type="submit" className="mt-1 h-9">
            Sign in
          </Button>
        </div>
        <div className="mt-6 flex items-center gap-2 border-t border-line pt-4 text-[11px] text-muted">
          <Dot tone="ok" />
          <span className="font-mono">https://wah-db.local</span>
          <span className="ml-auto flex items-center gap-1">
            <ShieldCheck size={12} className="text-ok" /> Certificate trusted
          </span>
        </div>
        <p className="mt-2 text-[11px] text-faint">Workstation: DIT-CART-01 · v0.1.0</p>
      </form>
    </div>
  );
}
