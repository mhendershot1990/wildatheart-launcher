import { useState } from "react";
import { HardDrive } from "lucide-react";
import { Link } from "react-router";
import { errorMessage } from "@/api/client";
import { useCopies, useLiveCopies } from "@/api/copies";
import { EmptyState } from "@/components/ui/Panel";
import { EngineBanner } from "@/screens/offload/EngineBanner";
import { CopyForm } from "./CopyForm";
import { CopyInfo } from "./CopyInfo";
import { CopyList } from "./CopyList";

/** Copy folders, check every file and keep the list. The server is optional (dev-docs/19). */
export function Copies() {
  useLiveCopies();
  const copies = useCopies();
  const [picked, setPicked] = useState<string>();
  const jobs = copies.data ?? [];
  const open = jobs.find((job) => job.jobId === picked) ?? jobs[0];
  return (
    <div className="flex h-full flex-col">
      <header className="drag flex h-11 shrink-0 items-center border-b border-line bg-panel pr-4 pl-20">
        <span className="text-[13px] font-semibold">Copy</span>
        <Link to="/" className="no-drag ml-auto text-xs text-muted hover:text-fg">
          Back to today&apos;s launcher
        </Link>
      </header>
      <CopyForm onStarted={setPicked} />
      <EngineBanner />
      {copies.error && <p className="px-6 py-3 text-xs text-err">{errorMessage(copies.error)}</p>}
      {open ? (
        <div className="flex min-h-0 flex-1">
          <CopyList jobs={jobs} open={open.jobId} onOpen={setPicked} />
          <CopyInfo key={open.jobId} job={open} />
        </div>
      ) : (
        copies.isSuccess && <EmptyState icon={<HardDrive size={28} />} title="No copies yet" />
      )}
    </div>
  );
}
