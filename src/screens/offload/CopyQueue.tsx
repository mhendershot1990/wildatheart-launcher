import { ArrowDown, ArrowUp } from "lucide-react";
import { useCopydJobs, useCopyQueue } from "@/api/copyd";
import { useMoveCopyJob } from "@/api/mutations";
import { Button } from "@/components/ui/Button";
import { Panel, PanelHeader } from "@/components/ui/Panel";
import { formatBytes } from "@/lib/format";

/** The copies waiting on this workstation, next one first. One runs at a time. */
export function CopyQueue() {
  const queue = useCopyQueue().data ?? [];
  const jobs = useCopydJobs().data ?? [];
  const move = useMoveCopyJob();
  if (queue.length === 0) return null;
  const button = (jobId: string, direction: "up" | "down", label: string, disabled: boolean) => (
    <Button
      size="sm"
      variant="ghost"
      aria-label={`Move ${label} ${direction}`}
      icon={direction === "up" ? <ArrowUp size={12} /> : <ArrowDown size={12} />}
      disabled={disabled || move.isPending}
      onClick={() => move.mutate({ jobId, direction })}
    />
  );
  return (
    <Panel>
      <PanelHeader title="Copy queue" meta="Next one first. Copies run one at a time." />
      <ol className="flex flex-col px-4 py-2">
        {queue.map((jobId, i) => {
          const job = jobs.find((j) => j.jobId === jobId);
          const label = job?.label ?? jobId;
          return (
            <li key={jobId} className="flex items-center gap-3 py-1 text-xs">
              <span className="w-4 tabular-nums text-faint">{i + 1}</span>
              <span className="font-medium">{label}</span>
              {job && (
                <span className="text-faint">
                  {job.filesTotal} files · {formatBytes(job.bytesTotal)}
                </span>
              )}
              <span className="ml-auto flex">
                {button(jobId, "up", label, i === 0)}
                {button(jobId, "down", label, i === queue.length - 1)}
              </span>
            </li>
          );
        })}
      </ol>
    </Panel>
  );
}
