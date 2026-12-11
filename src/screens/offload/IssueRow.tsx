import { useState } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { useAcceptIssue, useAcknowledgeIssue, useRetryOffload } from "@/api/mutations";
import type { OffloadDetail, OffloadIssue } from "@/api/types";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { useProjectId } from "@/state/project";
import { useSession } from "@/state/session";

function AcceptModal({ issue, onClose }: { issue: OffloadIssue; onClose: () => void }) {
  const accept = useAcceptIssue();
  const [note, setNote] = useState("");
  return (
    <Modal
      title="Accept issue"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={!note.trim() || accept.isPending}
            onClick={() => accept.mutate({ uuid: issue.uuid, note }, { onSuccess: onClose })}
          >
            Accept
          </Button>
        </>
      }
    >
      <p className="mb-3 text-xs text-muted">
        Accepting means this can't be fixed (e.g. corrupted in camera). The file stays failed but no
        longer blocks the offload. {issue.message}
      </p>
      <Field label="Note (required)">
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={3}
          className="rounded-md border border-line bg-bg p-2.5 text-[13px] focus:border-accent focus:outline-none"
        />
      </Field>
    </Modal>
  );
}

/** The latest attempt for the destination an issue is about, if OffShoot has given it an id. */
function retryTarget(issue: OffloadIssue, offload: OffloadDetail) {
  const latest = offload.destinations
    .filter((d) => d.label === issue.destination_label)
    .sort((a, b) => b.attempt - a.attempt)[0];
  if (!latest?.offshoot_transfer_id) return null;
  return { uuid: offload.uuid, label: latest.label, transferId: latest.offshoot_transfer_id };
}

function RetryButton({ issue, offload }: { issue: OffloadIssue; offload: OffloadDetail }) {
  const retry = useRetryOffload(useProjectId());
  const target = retryTarget(issue, offload);
  if (!target) return null;
  return (
    <Button
      size="sm"
      icon={<RotateCcw size={12} />}
      disabled={retry.isPending}
      onClick={() => retry.mutate(target)}
    >
      Retry
    </Button>
  );
}

export function IssueRow({ issue, offload }: { issue: OffloadIssue; offload: OffloadDetail }) {
  const { info } = useSession();
  const acknowledge = useAcknowledgeIssue();
  const [accepting, setAccepting] = useState(false);
  const role = info?.user.role;
  const canAccept = role === "producer" || role === "admin";

  return (
    <div className="flex items-center gap-3 border-t border-line px-4 py-2 text-xs">
      <AlertTriangle size={14} className={issue.severity === "error" ? "text-err" : "text-warn"} />
      <span className="font-mono text-[11px] text-muted">{issue.kind}</span>
      <span className="flex-1">
        {issue.message}
        {issue.file_path && <span className="ml-1 font-mono text-faint">{issue.file_path}</span>}
      </span>
      <RetryButton issue={issue} offload={offload} />
      {!issue.acknowledged_at && (
        <Button size="sm" variant="ghost" onClick={() => acknowledge.mutate(issue.uuid)}>
          Acknowledge
        </Button>
      )}
      {canAccept && (
        <Button size="sm" variant="ghost" onClick={() => setAccepting(true)}>
          Accept…
        </Button>
      )}
      {accepting && <AcceptModal issue={issue} onClose={() => setAccepting(false)} />}
    </div>
  );
}
