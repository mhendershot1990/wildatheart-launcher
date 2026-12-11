import { useState } from "react";
import type { LauncherSettings } from "../../../shared/bridge";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { errorMessage } from "@/api/client";
import { keys } from "@/api/keys";
import { useUpdateSettings } from "@/api/mutations";
import { useHealth, useSettings } from "@/api/queries";
import { Field, Input } from "@/components/ui/Field";
import { Dot } from "@/components/ui/StatusPill";

function HealthLine() {
  const health = useHealth();
  if (health.isPending) return <span className="text-faint">Checking server…</span>;
  if (health.isError) {
    return (
      <span className="flex items-center gap-1.5 text-err">
        <ShieldAlert size={12} /> {errorMessage(health.error)}
      </span>
    );
  }
  return (
    <span className="flex items-center gap-1.5">
      <Dot tone={health.data.db_ok ? "ok" : "err"} />
      Server {health.data.version}
      <ShieldCheck size={12} className="ml-2 text-ok" /> Certificate trusted
    </span>
  );
}

/** Server URL + workstation id: entered once at workstation setup (dev-docs/07). */
export function ConnectionFields() {
  const settings = useSettings();
  if (!settings.data) return null;
  return <ConnectionForm initial={settings.data} />;
}

function ConnectionForm({ initial }: { initial: LauncherSettings }) {
  const update = useUpdateSettings();
  const client = useQueryClient();
  const [serverUrl, setServerUrl] = useState(initial.serverUrl);
  const [workstationId, setWorkstationId] = useState(initial.workstationId);

  const save = () =>
    update.mutate(
      { serverUrl, workstationId: workstationId.trim() },
      { onSuccess: () => void client.invalidateQueries({ queryKey: keys.health }) },
    );

  return (
    <div className="flex flex-col gap-3 border-t border-line pt-4">
      <Field label="Server">
        <Input
          className="font-mono"
          value={serverUrl}
          onChange={(e) => setServerUrl(e.target.value)}
          onBlur={save}
        />
      </Field>
      <Field label="Workstation ID" hint="Shown in the server admin UI under Workstations.">
        <Input
          className="font-mono"
          value={workstationId}
          placeholder="0193…"
          onChange={(e) => setWorkstationId(e.target.value)}
          onBlur={save}
        />
      </Field>
      <div className="text-[11px] text-muted">
        <HealthLine />
      </div>
    </div>
  );
}
