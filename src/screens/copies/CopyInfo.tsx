import { bridge, errorMessage } from "@/api/client";
import { useCopyResult, useRegisterAgain, useRegistration } from "@/api/copies";
import { useBridgeAction } from "@/api/mutations";
import { Button } from "@/components/ui/Button";
import { ShowInFinder } from "@/screens/offload/ShowInFinder";
import { cx } from "@/lib/cx";
import { formatBytes, formatTime } from "@/lib/format";
import type { CopyResult, Registration } from "../../../shared/copies";
import type { JobDetail, JobState } from "../../../shared/copyd";
import { ProxyStatus } from "./ProxyStatus";
import { copyText, copyTone, framesText } from "./copyText";

const CAN_STOP: JobState[] = ["running", "scheduled", "paused", "suspended"];

function Actions({ job }: { job: JobDetail }) {
  const run = useBridgeAction();
  const cancel = () => {
    if (window.confirm(`Cancel copying ${job.label}? It can't be resumed.`)) {
      run(() => bridge().copies.cancel(job.jobId))();
    }
  };
  return (
    <div className="ml-auto flex gap-2">
      {(job.state === "running" || job.state === "scheduled") && (
        <Button onClick={run(() => bridge().copyd.pause(job.jobId))}>Pause</Button>
      )}
      {(job.state === "paused" || job.state === "suspended") && (
        <Button variant="primary" onClick={run(() => bridge().copyd.resume(job.jobId))}>
          Resume
        </Button>
      )}
      {job.state === "failed" && (
        <Button variant="primary" onClick={run(() => bridge().copies.retry(job.jobId))}>
          Copy what&apos;s missing
        </Button>
      )}
      {CAN_STOP.includes(job.state) && <Button onClick={cancel}>Cancel</Button>}
    </div>
  );
}

function backupText(job: JobDetail, result: CopyResult | undefined, path: string): string {
  const backup = result?.backups.find((b) => b.path === path);
  if (!backup) return "";
  const when = job.finishedAt ? `, ${formatTime(job.finishedAt)}` : "";
  return `${backup.verified} of ${backup.files} files verified${when}`;
}

function Backups({ job, result }: { job: JobDetail; result?: CopyResult }) {
  return (
    <ul className="flex flex-col gap-1">
      {job.destinations.map((d) => (
        <li key={d.id} className="flex items-center gap-3">
          <span className="truncate font-mono text-xs">{d.rootPath}</span>
          <span className="shrink-0 text-xs text-muted">{backupText(job, result, d.rootPath)}</span>
          <ShowInFinder folder={d.rootPath} />
        </li>
      ))}
    </ul>
  );
}

function registrationText(registration: Registration): string {
  if (registration.state === "done") return `On the server: ${registration.clips} clips`;
  if (registration.state === "refused") return `Not on the server. ${registration.problem}`;
  return "Waiting to be registered on the server";
}

function OnServer({ job }: { job: JobDetail }) {
  const registration = useRegistration(job).data;
  const again = useRegisterAgain(job.jobId);
  if (!registration) return null;
  return (
    <div className="flex items-center gap-3 text-xs">
      <span className={registration.state === "refused" ? "text-err" : "text-muted"}>
        {registrationText(registration)}
      </span>
      <Button size="sm" disabled={again.isPending} onClick={() => again.mutate()}>
        Send again
      </Button>
    </div>
  );
}

function Files({ result }: { result: CopyResult }) {
  const { hidden } = result;
  return (
    <table className="w-full text-xs">
      <thead className="text-left text-faint">
        <tr>
          <th className="py-1.5 font-medium">File</th>
          <th className="py-1.5 text-right font-medium">Size</th>
        </tr>
      </thead>
      <tbody>
        {result.files.map((file) => (
          <tr key={file.path} className="border-t border-line">
            <td className="py-1.5 font-mono">
              {file.path}
              {file.frames && <span className="block text-muted">{framesText(file.frames)}</span>}
              {file.problem && <span className="block text-err">{file.problem}</span>}
            </td>
            <td className="py-1.5 text-right whitespace-nowrap tabular-nums">
              {formatBytes(file.size)}
            </td>
          </tr>
        ))}
      </tbody>
      {hidden > 0 && <caption className="caption-bottom py-2">and {hidden} more files</caption>}
    </table>
  );
}

/** One copy: where it went, what was verified, and its files. */
export function CopyInfo({ job }: { job: JobDetail }) {
  const result = useCopyResult(job);
  return (
    <main className="flex min-w-0 flex-1 flex-col gap-5 overflow-y-auto px-6 py-4">
      <header className="flex items-start">
        <div>
          <h1 className="text-lg font-semibold">{job.label}</h1>
          <p className={cx("text-xs", copyTone(job))}>{copyText(job)}</p>
        </div>
        <Actions job={job} />
      </header>
      <p className="text-xs text-muted">
        {job.filesTotal} files, {formatBytes(job.bytesTotal)}, from{" "}
        <span className="font-mono">{job.sourcePath}</span>
      </p>
      <Backups job={job} result={result.data} />
      <OnServer job={job} />
      <ProxyStatus job={job} />
      {result.error && <p className="text-xs text-err">{errorMessage(result.error)}</p>}
      {result.data && <Files result={result.data} />}
    </main>
  );
}
