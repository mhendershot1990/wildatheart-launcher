import { useState } from "react";
import { ShieldCheck, Upload } from "lucide-react";
import { useOffloads } from "@/api/queries";
import { PageHeader } from "@/components/ui/Panel";
import { QueryState } from "@/components/ui/QueryState";
import { Segmented } from "@/components/ui/Tabs";
import { useProjectId } from "@/state/project";
import { needsAttention } from "@/lib/status";
import { CopyQueue } from "./CopyQueue";
import { OffloadCard } from "./OffloadCard";
import { OffloadWizard } from "./OffloadWizard";
import { sourceFromOffload, type OffloadSource } from "./registration";

export function Offloads() {
  const projectId = useProjectId();
  const offloads = useOffloads(projectId);
  const [filter, setFilter] = useState<"active" | "all">("active");
  const shown = (offloads.data ?? []).filter(
    (o) =>
      filter === "all" ||
      needsAttention(o.status) ||
      (o.waiting_file_count > 0 && o.status !== "canceled") ||
      o.jobs.some((job) => job.resolve_part === "not_sent"),
  );
  const [rest, setRest] = useState<OffloadSource | null>(null);
  return (
    <div className="flex-1 overflow-auto">
      <PageHeader
        title="Offloads"
        subtitle="Live progress from this workstation's copy engine, checked by the server against each source's file list."
        actions={
          <Segmented
            tabs={[
              { id: "active", label: "Needs attention" },
              { id: "all", label: "All" },
            ]}
            value={filter}
            onChange={setFilter}
          />
        }
      />
      <div className="px-6 pb-3 empty:hidden">
        <CopyQueue />
      </div>
      <QueryState
        query={offloads}
        isEmpty={() => shown.length === 0}
        empty={
          filter === "active"
            ? {
                icon: <ShieldCheck size={28} />,
                title: "Nothing needs attention",
                body: "Every offload is complete.",
              }
            : {
                icon: <Upload size={28} />,
                title: "No offloads yet",
                body: "Start one from Volumes.",
              }
        }
      >
        {() => (
          <div className="flex flex-col gap-3 px-6 pb-6">
            {shown.map((o) => (
              <OffloadCard key={o.uuid} offload={o} onRest={() => setRest(sourceFromOffload(o))} />
            ))}
          </div>
        )}
      </QueryState>
      {rest && <OffloadWizard source={rest} onClose={() => setRest(null)} />}
    </div>
  );
}
