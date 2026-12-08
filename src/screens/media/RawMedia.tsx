import { useMemo, useState } from "react";
import { Film, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Search, Select } from "@/components/ui/Field";
import { EmptyState, PageHeader } from "@/components/ui/Panel";
import { useNotWired } from "@/components/ui/Toast";
import { formatBytes } from "@/lib/format";
import { clips, rolls } from "@/mock/media";
import type { Clip, ClipStatus } from "@/types/api";
import { ClipDetail } from "./ClipDetail";
import { ClipTable } from "./ClipTable";
import { RollTree, type RollFilter } from "./RollTree";

function inFolder(c: Clip, f: RollFilter): boolean {
  if (f.day && c.day_number !== f.day) return false;
  if (f.camera && c.camera !== f.camera) return false;
  return !f.roll || c.roll === f.roll;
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

export function RawMedia() {
  const notWired = useNotWired();
  const [filter, setFilter] = useState<RollFilter>({});
  const [status, setStatus] = useState("all");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Clip | null>(null);
  const shown = useMemo(
    () => clips.filter((c) => matches(c, filter, status, query)),
    [filter, status, query],
  );
  const totalBytes = shown.reduce((sum, c) => sum + c.bytes, 0);

  return (
    <div className="flex min-h-0 flex-1">
      <div className="w-60 shrink-0 overflow-auto border-r border-line">
        <RollTree rolls={rolls} value={filter} onChange={setFilter} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <PageHeader
          title="Raw media"
          subtitle={`${shown.length} clips · ${formatBytes(totalBytes)}`}
          actions={
            <>
              <Search value={query} onChange={setQuery} placeholder="Filter clips…" />
              <StatusFilter value={status} onChange={setStatus} />
              <Button icon={<Sparkles size={14} />} onClick={notWired("Request proxies")}>
                Request proxies
              </Button>
            </>
          }
        />
        <div className="min-h-0 flex-1 overflow-auto px-6 pb-6">
          {shown.length === 0 ? (
            <EmptyState
              icon={<Film size={28} />}
              title="No clips"
              body="Nothing matches these filters, or the roll hasn't been offloaded yet."
            />
          ) : (
            <ClipTable clips={shown} selected={selected} onSelect={setSelected} />
          )}
        </div>
      </div>
      {selected && <ClipDetail clip={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}
