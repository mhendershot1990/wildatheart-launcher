import { copyJobFor, jobsFor, useCopydJobs } from "@/api/copyd";
import type { JobDetail, StartedJob, StartedOffload } from "../../../shared/copyd";
import { JobProgress } from "./JobProgress";

/** One copy job; shows the start response until events arrive. */
function StartedCopy({ started, jobs }: { started: StartedJob; jobs: JobDetail[] | undefined }) {
  const { copyJobUuid } = started;
  const copy = copyJobFor(jobs, copyJobUuid) ?? started.copyJob;
  const index = jobsFor(jobs, copyJobUuid).find((j) => j.mode === "index") ?? started.indexJob;
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-[13px] font-semibold">{started.label}</h3>
      {started.error && (
        <p className="text-xs text-err">
          Didn't start: {started.error}. Its files wait for another copy job (Offloads → Copy the
          rest).
        </p>
      )}
      {copy && <JobProgress job={copy} />}
      {index && <JobProgress job={index} />}
      {started.indexError && (
        <p className="text-[11px] text-warn">
          The files left in place weren't read: {started.indexError}
        </p>
      )}
    </section>
  );
}

export function CopyingStep({ started }: { started: StartedOffload }) {
  const jobs = useCopydJobs().data;
  if (started.jobs.length === 0) {
    return <p className="text-xs text-muted">Saved: the rest of the files are skipped.</p>;
  }
  return (
    <div className="flex flex-col gap-4">
      {started.jobs.map((job) => (
        <StartedCopy key={job.copyJobUuid} started={job} jobs={jobs} />
      ))}
      <p className="text-[11px] text-faint">
        Copy jobs run one at a time and keep going if you close this. Follow, reorder, retry or
        cancel them under Offloads.
      </p>
    </div>
  );
}
