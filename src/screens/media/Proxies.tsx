import { useMemo, useState } from "react";
import { Clapperboard, Link2, Sparkles } from "lucide-react";
import { bridge } from "@/api/client";
import { useLookups } from "@/api/lookups";
import { useBridgeAction } from "@/api/mutations";
import { useClips, usePresets } from "@/api/queries";
import type { Clip, ProxyPreset } from "@/api/types";
import { FilterControls, SelectionSummary } from "@/components/list/ListToolbar";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Field";
import { PageHeader, Stat } from "@/components/ui/Panel";
import { QueryState } from "@/components/ui/QueryState";
import { useListFilter } from "@/lib/useListFilter";
import { useSelection } from "@/lib/useSelection";
import { useProjectId } from "@/state/project";
import { NewJobModal } from "../transcode/NewJobModal";
import { useClipFilterOptions, useClipIds } from "./clipFilters";
import { ProxyMatrix } from "./ProxyMatrix";
import { ClipsLoading } from "./ClipsLoading";

const NO_CLIPS: Clip[] = [];
const NO_PRESETS: ProxyPreset[] = [];

function ProxyStats({ clips }: { clips: Clip[] }) {
  const all = clips.flatMap((c) => c.proxies ?? []);
  const count = (state: string) => all.filter((p) => p.state === state).length;
  return (
    <div className="grid grid-cols-4 gap-3 px-6 pb-4">
      <Stat label="Completed" value={count("completed")} tone="text-ok" />
      <Stat label="Rendering" value={count("rendering")} tone="text-accent" />
      <Stat label="Queued" value={count("queued")} />
      <Stat label="Failed" value={count("failed")} tone="text-err" />
    </div>
  );
}

function PresetFilter({
  presets,
  value,
  onChange,
}: {
  presets: ProxyPreset[];
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <Select
      aria-label="Preset columns"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="h-7 w-48 text-xs"
    >
      <option value="all">All presets</option>
      {presets.map((p) => (
        <option key={p.uuid} value={p.uuid}>
          {p.name}
        </option>
      ))}
    </Select>
  );
}

export function Proxies() {
  const projectId = useProjectId();
  const clips = useClips(projectId);
  const presets = usePresets().data ?? NO_PRESETS;
  const run = useBridgeAction();
  const lookups = useLookups(projectId);
  const filter = useListFilter(clips.data ?? NO_CLIPS, useClipFilterOptions(lookups, true));
  const selection = useSelection({ visibleIds: useClipIds(filter.shown) });
  const [preset, setPreset] = useState("all");
  const [creating, setCreating] = useState(false);
  const shownPresets = useMemo(
    () => presets.filter((p) => preset === "all" || p.uuid === preset),
    [presets, preset],
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="Proxies"
        subtitle="Proxy renders per clip and preset, and whether Resolve has them linked."
        actions={
          <>
            <PresetFilter presets={presets} value={preset} onChange={setPreset} />
            <Button
              icon={<Link2 size={14} />}
              onClick={run(() => bridge().resolve.relinkProxies(projectId))}
            >
              Relink in Resolve
            </Button>
            <Button
              variant="primary"
              icon={<Sparkles size={14} />}
              onClick={() => setCreating(true)}
            >
              {selection.count ? `Render ${selection.count} clips` : "Request proxies"}
            </Button>
          </>
        }
      />
      <ProxyStats clips={clips.data ?? NO_CLIPS} />
      <div className="flex flex-wrap items-center justify-between gap-2 px-6 pb-3">
        <FilterControls filter={filter}>
          <ClipsLoading />
        </FilterControls>
        <SelectionSummary selection={selection} />
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-6 pb-6">
        <QueryState
          query={clips}
          isEmpty={() => filter.shown.length === 0}
          empty={{
            icon: <Clapperboard size={28} />,
            title: "No clips",
            body: "Nothing matches these filters, or no roll has been offloaded yet.",
          }}
        >
          {() => <ProxyMatrix clips={filter.shown} presets={shownPresets} selection={selection} />}
        </QueryState>
      </div>
      {creating && (
        <NewJobModal selection={[...selection.selected]} onClose={() => setCreating(false)} />
      )}
    </div>
  );
}
