import { Pause, Play } from "lucide-react";
import { bridge } from "@/api/client";
import { useBridgeAction } from "@/api/mutations";
import { Button } from "@/components/ui/Button";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { StatusPill } from "@/components/ui/StatusPill";
import { formatBytes } from "@/lib/format";
import { toneFor } from "@/lib/status";
import type { JobDetail } from "../../../shared/copyd";

const BAR_TONES = { ok: "bg-ok", err: "bg-err", warn: "bg-warn" } as const;

function barTone(state: string): string {
  const tone = toneFor(state);
  return tone in BAR_TONES ? BAR_TONES[tone as keyof typeof BAR_TONES] : "bg-info";
}

function PauseResume({ job }: { job: JobDetail }) {
  const run = useBridgeAction();
  if (job.state === "running") {
    return (
      <Button
        size="sm"
        variant="ghost"
        icon={<Pause size={12} />}
        onClick={run(() => bridge().copyd.pause(job.jobId))}
      >
        Pause
      </Button>
    );
  }
  if (job.state === "paused") {
    return (
      <Button
        size="sm"
        variant="ghost"
        icon={<Play size={12} />}
        onClick={run(() => bridge().copyd.resume(job.jobId))}
      >
        Resume
      </Button>
    );
  }
  return null;
}

/** Live progress of one wah-copyd job on this workstation (updated by helper events). */
export function JobProgress({ job }: { job: JobDetail }) {
  const fraction =
    job.bytesTotal > 0 ? job.bytesDone / job.bytesTotal : job.state === "completed" ? 1 : 0;
  return (
    <div className="flex flex-col gap-1.5" data-testid={`job-${job.jobId}`}>
      <div className="flex items-center gap-2 text-xs">
        <span className="font-medium">{job.mode === "index" ? "Index in place" : "Copy"}</span>
        <StatusPill status={job.state} />
        <span className="ml-auto tabular-nums text-muted">
          {job.filesDone} / {job.filesTotal} files · {formatBytes(job.bytesDone)} /{" "}
          {formatBytes(job.bytesTotal)} · {Math.round(fraction * 100)}%
        </span>
        <PauseResume job={job} />
      </div>
      <ProgressBar value={fraction} tone={barTone(job.state)} />
      {job.errorSummary && <p className="text-[11px] text-err">{job.errorSummary}</p>}
    </div>
  );
}
