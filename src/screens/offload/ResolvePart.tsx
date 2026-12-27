import { useResolvePart } from "@/api/mutations";
import type { CopyJob } from "@/api/types";
import { Button } from "@/components/ui/Button";
import { useProjectId } from "@/state/project";

/** What happens in Resolve after this copy, for a Full workflow. */
export function ResolvePart({ job }: { job: CopyJob }) {
  const change = useResolvePart(useProjectId());
  if (job.resolve_part === null) return null;
  if (job.resolve_part === "sent") {
    return <p className="text-xs text-muted">Sent to Resolve: see Transcode jobs.</p>;
  }
  const refused = job.resolve_part === "not_sent";
  const button = (label: string, send: boolean) => (
    <Button
      size="sm"
      variant="ghost"
      disabled={change.isPending}
      onClick={() => change.mutate({ uuid: job.uuid, send })}
    >
      {label}
    </Button>
  );
  return (
    <div className="flex items-center gap-2 text-xs">
      <p className={refused ? "text-warn" : "text-muted"}>
        {refused
          ? `The copy is fine, but it wasn't sent to Resolve: ${job.resolve_error}`
          : "Goes to Resolve once this copy is verified."}
      </p>
      <span className="ml-auto flex shrink-0 gap-1">
        {refused && button("Try again", true)}
        {button("Don't send", false)}
      </span>
    </div>
  );
}
