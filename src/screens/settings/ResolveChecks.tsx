import type { ReactNode } from "react";
import { AlertTriangle, CheckCircle2, HelpCircle, RefreshCw, XCircle } from "lucide-react";
import { useResolveReadiness } from "@/api/useResolveReadiness";
import { Button } from "@/components/ui/Button";
import { formatTime } from "@/lib/format";
import type { CheckState, ResolveCheck } from "@/lib/resolveReadiness";
import { useResolveStatus } from "@/api/resolveQueries";

const ICONS: Record<CheckState, ReactNode> = {
  ok: <CheckCircle2 size={15} className="text-ok" />,
  warn: <AlertTriangle size={15} className="text-warn" />,
  failed: <XCircle size={15} className="text-err" />,
  unknown: <HelpCircle size={15} className="text-faint" />,
};

function CheckRow({ check }: { check: ResolveCheck }) {
  return (
    <li className="flex gap-2.5 py-2" aria-label={`${check.label}: ${check.state}`}>
      <span className="mt-0.5">{ICONS[check.state]}</span>
      <div className="min-w-0 text-xs">
        <div className="font-medium text-fg">{check.label}</div>
        <div className="text-muted">{check.detail}</div>
        {check.fix && check.state !== "ok" && (
          <div className="mt-0.5 text-faint">Fix: {check.fix}</div>
        )}
      </div>
    </li>
  );
}

/** Each Resolve check on this Mac with its fix, and a re-check button. */
export function ResolveChecks() {
  const { readiness, refetch } = useResolveReadiness();
  const local = useResolveStatus();
  return (
    <div className="flex flex-col gap-2">
      {readiness ? (
        <ul className="divide-y divide-line/60 rounded-md border border-line px-3">
          {readiness.checks.map((c) => (
            <CheckRow key={c.id} check={c} />
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted">
          {local.isError ? `Couldn't check Resolve: ${String(local.error)}` : "Checking Resolve…"}
        </p>
      )}
      <div className="flex items-center gap-3">
        <Button
          size="sm"
          icon={<RefreshCw size={13} className={local.isFetching ? "animate-spin" : ""} />}
          onClick={refetch}
          disabled={local.isFetching}
        >
          Re-check
        </Button>
        {local.data && (
          <span className="text-[11px] text-faint">Checked {formatTime(local.data.checkedAt)}</span>
        )}
      </div>
    </div>
  );
}
