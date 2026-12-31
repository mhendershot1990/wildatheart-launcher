import { ProgressBar } from "@/components/ui/ProgressBar";
import { cx } from "@/lib/cx";
import { formatTime } from "@/lib/format";
import type { JobDetail } from "../../../shared/copyd";
import { copyText, copyTone } from "./copyText";

function CopyRow({ job, isOpen, onOpen }: { job: JobDetail; isOpen: boolean; onOpen: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={isOpen}
      onClick={onOpen}
      className={cx(
        "flex w-full flex-col gap-1 border-b border-line px-4 py-2.5 text-left",
        isOpen ? "bg-accent/12" : "hover:bg-hover",
      )}
    >
      <span className="flex items-baseline gap-2">
        <span className="truncate font-medium">{job.label}</span>
        <span className="ml-auto shrink-0 text-[11px] text-faint">{formatTime(job.createdAt)}</span>
      </span>
      <span className={cx("text-xs", copyTone(job))}>{copyText(job)}</span>
      {job.state === "running" && (
        <ProgressBar value={job.bytesTotal ? job.bytesDone / job.bytesTotal : 0} tone="bg-info" />
      )}
    </button>
  );
}

export function CopyList({
  jobs,
  open,
  onOpen,
}: {
  jobs: JobDetail[];
  open?: string;
  onOpen: (jobId: string) => void;
}) {
  return (
    <nav aria-label="Copies" className="w-80 shrink-0 overflow-y-auto border-r border-line">
      {jobs.map((job) => (
        <CopyRow
          key={job.jobId}
          job={job}
          isOpen={job.jobId === open}
          onOpen={() => onOpen(job.jobId)}
        />
      ))}
    </nav>
  );
}
