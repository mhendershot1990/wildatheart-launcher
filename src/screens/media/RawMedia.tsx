import { useMemo, useState } from "react";
import { Film, Sparkles } from "lucide-react";
import { useLookups } from "@/api/lookups";
import { useClips, useRolls } from "@/api/queries";
import type { Clip, ClipStatus } from "@/api/types";
import { Button } from "@/components/ui/Button";
import { Search, Select } from "@/components/ui/Field";
import { PageHeader } from "@/components/ui/Panel";
import { QueryState } from "@/components/ui/QueryState";
import { formatBytes } from "@/lib/format";
import { useProjectId } from "@/state/project";
import { NewJobModal } from "../transcode/NewJobModal";
import { ClipDetail } from "./ClipDetail";
import { ClipTable } from "./ClipTable";
import { RollTree, type RollFilter } from "./RollTree";

function inFolder(c: Clip, f: RollFilter): boolean {
  if (f.day !== undefined && c.shoot_day_uuid !== f.day) return false;
  if (f.camera !== undefined && c.camera_uuid !== f.camera) return false;
  return !f.roll || c.roll_uuid === f.roll;
}

function matches(c: Clip, f: RollFilter, status: string, q: string): boolean {
  if (!inFolder(c, f)) return false;
  if (status !== "all" && c.status !== status) return false;
  return c.clip_name.toLowerCase().includes(q.toLowerCase());
}

const STATUSES: Array<ClipStatus | "all"> = [
  "all",
  "secured",
  "partial",
  "copying",
  "failed",
  "missing",
  "registered",
];

function StatusFilter({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value)} className="h-7 w-36 text-xs">
      {STATUSES.map((s) => (
        <option key={s} value={s}>
          {s === "all" ? "All statuses" : s}
        </option>
      ))}
    </Select>
  );
}

/** "N clips · size", leaving the size out while the server's list rows don't carry it. */
function clipsSubtitle(clips: Clip[]): string {
  const sizes = clips.map((c) => c.bytes).filter((b): b is number => b !== undefined);
  if (sizes.length === 0) return `${clips.length} clips`;
  return `${clips.length} clips · ${formatBytes(sizes.reduce((sum, b) => sum + b, 0))}`;
}

export function RawMedia() {
  const projectId = useProjectId();
  const clips = useClips(projectId);
  const rolls = useRolls(projectId);
  const lookups = useLookups(projectId);
  const [filter, setFilter] = useState<RollFilter>({});
  const [status, setStatus] = useState("all");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Clip | null>(null);
  const [requesting, setRequesting] = useState(false);
  const shown = useMemo(
    () => (clips.data ?? []).filter((c) => matches(c, filter, status, query)),
    [clips.data, filter, status, query],
  );

  return (
    <div className="flex min-h-0 flex-1">
      <div className="w-60 shrink-0 overflow-auto border-r border-line">
        <RollTree rolls={rolls.data ?? []} lookups={lookups} value={filter} onChange={setFilter} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <PageHeader
          title="Raw media"
          subtitle={clipsSubtitle(shown)}
          actions={
            <>
              <Search value={query} onChange={setQuery} placeholder="Filter clips…" />
              <StatusFilter value={status} onChange={setStatus} />
              <Button icon={<Sparkles size={14} />} onClick={() => setRequesting(true)}>
                Request proxies
              </Button>
            </>
          }
        />
        <div className="min-h-0 flex-1 overflow-auto px-6 pb-6">
          <QueryState
            query={clips}
            isEmpty={() => shown.length === 0}
            empty={{
              icon: <Film size={28} />,
              title: "No clips",
              body: "Nothing matches these filters, or no roll has been offloaded yet.",
            }}
          >
            {() => (
              <ClipTable
                clips={shown}
                lookups={lookups}
                selected={selected}
                onSelect={setSelected}
              />
            )}
          </QueryState>
        </div>
      </div>
      {selected && (
        <ClipDetail clip={selected} lookups={lookups} onClose={() => setSelected(null)} />
      )}
      {requesting && <NewJobModal onClose={() => setRequesting(false)} />}
    </div>
  );
}
