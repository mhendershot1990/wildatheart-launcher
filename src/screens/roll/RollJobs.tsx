import { bridge } from "@/api/client";
import { isActiveJob, useCopydJobs } from "@/api/copyd";
import { useBridgeAction } from "@/api/mutations";
import { useRollResults } from "@/api/rolls";
import { Button } from "@/components/ui/Button";
import { Panel, PanelHeader } from "@/components/ui/Panel";
import { JobProgress } from "@/screens/offload/JobProgress";
import type { JobDetail } from "../../../shared/copyd";
import type { RollResult } from "../../../shared/rolls";

const isRoll = (job: JobDetail) =>
  Boolean((job.metadata as { roll?: unknown } | undefined | null)?.roll);

function resultText(result: RollResult | undefined): string {
  if (!result) return "";
  if (result.error) return `Not all on the server: ${result.error}`;
  return `${result.clips} ${result.clips === 1 ? "clip" : "clips"} recorded on the server`;
}

function RollJob({ job, result }: { job: JobDetail; result: RollResult | undefined }) {
  const run = useBridgeAction();
  return (
    <Panel>
      <PanelHeader title={job.label} />
      <div className="flex flex-col gap-2 p-4">
        <JobProgress job={job} />
        {!isActiveJob(job) && (
          <div className="flex items-center gap-3 text-xs">
            <span className={result?.error ? "text-err" : "text-ok"}>{resultText(result)}</span>
            <Button
              size="sm"
              variant="ghost"
              className="ml-auto"
              onClick={run(() => bridge().rolls.sendAgain(job.jobId))}
            >
              Send again
            </Button>
          </div>
        )}
      </div>
    </Panel>
  );
}

/** The rolls copied on this Mac, and whether the server has them. */
export function RollJobs() {
  const jobs = useCopydJobs().data?.filter(isRoll) ?? [];
  const results = useRollResults().data ?? [];
  return jobs.map((job) => (
    <RollJob key={job.jobId} job={job} result={results.find((r) => r.jobId === job.jobId)} />
  ));
}
