import { useState } from "react";
import { AlertTriangle } from "lucide-react";
import { useAcceptIssue, useAcknowledgeIssue } from "@/api/mutations";
import type { OffloadIssue } from "@/api/types";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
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

/** A short hint from the issue's details (a file path or destination), when it has one. */
export function issueDetail(issue: OffloadIssue): string | null {
  const d = issue.details_json ?? {};
  for (const key of ["path", "file", "destination", "destination_label"]) {
    if (typeof d[key] === "string") return d[key];
  }
  return null;
}

export function IssueRow({ issue }: { issue: OffloadIssue }) {
  const { info } = useSession();
  const acknowledge = useAcknowledgeIssue();
  const [accepting, setAccepting] = useState(false);
  const role = info?.user.role;
  const canAccept = role === "producer" || role === "admin";
  const detail = issueDetail(issue);

  return (
    <div className="flex items-center gap-3 border-t border-line px-4 py-2 text-xs">
      <AlertTriangle size={14} className={issue.severity === "error" ? "text-err" : "text-warn"} />
      <span className="font-mono text-[11px] text-muted">{issue.kind}</span>
      <span className="flex-1">
        {issue.message}
        {detail && <span className="ml-1 font-mono text-faint">{detail}</span>}
      </span>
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
