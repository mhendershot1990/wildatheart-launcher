import { useProxyAction, useProxyState } from "@/api/proxies";
import { Button } from "@/components/ui/Button";
import type { JobDetail } from "../../../shared/copyd";
import type { ProxyChoice, ProxyState } from "../../../shared/proxies";

const choiceOf = (job: JobDetail) =>
  (job.metadata as { server?: { proxies?: ProxyChoice } } | undefined)?.server?.proxies;

function textOf(state: ProxyState | null | undefined): string {
  switch (state?.state) {
    case "waiting":
      return state.note ?? "waiting to start";
    case "making":
      return `${state.made} of ${state.total} made`;
    case "done":
      return `${state.files} made and on the server`;
    case "failed":
      return `not all made. ${state.problem}`;
    default:
      return "after the clips are on the server";
  }
}

const ACTIONS: Partial<Record<ProxyState["state"], ["makeAgain" | "stopMaking", string]>> = {
  waiting: ["stopMaking", "Stop"],
  making: ["stopMaking", "Stop"],
  failed: ["makeAgain", "Try again"],
};

/** Where a copy's proxies are at. */
export function ProxyStatus({ job }: { job: JobDetail }) {
  const choice = choiceOf(job);
  const isShown = choice !== undefined && job.state === "completed";
  const state = useProxyState(job.jobId, isShown).data;
  const act = useProxyAction(job.jobId);
  if (!isShown) return null;
  const [action, label] = (state && ACTIONS[state.state]) ?? [];
  return (
    <div className="flex items-center gap-3 text-xs">
      <span className={state?.state === "failed" ? "text-err" : "text-muted"}>
        {choice.label}: {textOf(state)}
      </span>
      {action && (
        <Button size="sm" disabled={act.isPending} onClick={() => act.mutate(action)}>
          {label}
        </Button>
      )}
    </div>
  );
}
