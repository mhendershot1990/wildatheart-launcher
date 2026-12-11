import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { KeyRound } from "lucide-react";
import { bridge } from "@/api/client";
import { useCopydStatus } from "@/api/copyd";
import { useSetAgentKey } from "@/api/mutations";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { StatusPill } from "@/components/ui/StatusPill";
import type { CopydStatus } from "../../../shared/copyd";
import { Section } from "./fields";

function AgentKeyModal({ onClose }: { onClose: () => void }) {
  const save = useSetAgentKey();
  const [key, setKey] = useState("");
  return (
    <Modal
      title="Copy agent key"
      onClose={onClose}
      footer={
        <Button
          variant="primary"
          disabled={!key.trim().startsWith("wah_") || save.isPending}
          onClick={() => save.mutate(key.trim(), { onSuccess: onClose })}
        >
          Save to Keychain
        </Button>
      }
    >
      <Field
        label="API key"
        hint="A copy_agent key bound to this workstation, created in the server admin UI."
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

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-3 text-xs">
      <span className="w-28 shrink-0 text-faint">{label}</span>
      {children}
    </div>
  );
}

function EngineRows({ status }: { status?: CopydStatus }) {
  const sender = status?.sender;
  if (!status || !sender) return <Row label="Helper">Checking…</Row>;
  return (
    <>
      <Row label="Helper">
        <StatusPill status={status.helper} />
        <span className="text-muted">{status.version ? `wah-copyd ${status.version}` : ""}</span>
      </Row>
      {status.error && (
        <Row label="Problem">
          <span className="text-err">{status.error}</span>
        </Row>
      )}
      <Row label="Event sender">
        <StatusPill status={sender.state} />
        <span className="text-muted">
          {sender.pending} waiting · {sender.sent} sent · {sender.rejected} rejected
        </span>
      </Row>
      {sender.lastError && (
        <Row label="Last error">
          <span className="text-warn">{sender.lastError}</span>
        </Row>
      )}
    </>
  );
}

export function CopyEngineSettings() {
  const status = useCopydStatus().data;
  const hasKey = useQuery({
    queryKey: ["copyd", "has-agent-key"],
    queryFn: () => bridge().copyd.hasAgentKey(),
  });
  const [settingKey, setSettingKey] = useState(false);
  return (
    <Section
      title="Copy engine"
      body="wah-copyd copies and verifies cards on this workstation and reports to the server. Its events go out with the copy agent key, or with your session when no key is set."
    >
      <EngineRows status={status} />
      <Row label="Agent key">
        <span className="text-muted">{hasKey.data ? "Saved in the Keychain" : "Not set"}</span>
      </Row>
      <div>
        <Button icon={<KeyRound size={14} />} onClick={() => setSettingKey(true)}>
          Set copy agent key…
        </Button>
      </div>
      {settingKey && <AgentKeyModal onClose={() => setSettingKey(false)} />}
    </Section>
  );
}
