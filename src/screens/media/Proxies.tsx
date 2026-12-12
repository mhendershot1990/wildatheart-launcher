import { Clapperboard, Send } from "lucide-react";
import { useState } from "react";
import { useLookups } from "@/api/lookups";
import { useClips } from "@/api/queries";
import { ITEM_JOBS, useLatestJobItems } from "@/api/resolveQueries";
import type { Clip } from "@/api/types";
import { FilterControls, SelectionSummary } from "@/components/list/ListToolbar";
import { Button } from "@/components/ui/Button";
import { PageHeader, Stat } from "@/components/ui/Panel";
import { QueryState } from "@/components/ui/QueryState";
import { useListFilter } from "@/lib/useListFilter";
import { useSelection } from "@/lib/useSelection";
import { useProjectId } from "@/state/project";
import { NewJobModal } from "../transcode/NewJobModal";
import { useSendBlocked } from "../transcode/sendGate";
import { useClipFilterOptions, useClipIds } from "./clipFilters";
import { ClipsLoading } from "./ClipsLoading";
import { ProxyMatrix, type LatestItems } from "./ProxyMatrix";

const NO_CLIPS: Clip[] = [];
const NO_ITEMS: LatestItems = new Map();

function ItemStats({ items }: { items: LatestItems }) {
  const all = [...items.values()];
  const count = (status: string) => all.filter((i) => i.status === status).length;
  return (
    <div className="grid grid-cols-4 gap-3 px-6 pb-4">
      <Stat label="Completed" value={count("completed")} tone="text-ok" />
      <Stat label="Running" value={count("running")} tone="text-accent" />
      <Stat label="Queued" value={count("queued")} />
      <Stat label="Failed" value={count("failed")} tone="text-err" />
    </div>
  );
}

export function Proxies() {
  const projectId = useProjectId();
  const clips = useClips(projectId);
  const items = useLatestJobItems(projectId).data ?? NO_ITEMS;
  const blocked = useSendBlocked();
  const lookups = useLookups(projectId);
  const filter = useListFilter(clips.data ?? NO_CLIPS, useClipFilterOptions(lookups, true));
  const selection = useSelection({ visibleIds: useClipIds(filter.shown) });
  const [creating, setCreating] = useState(false);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="Proxies"
        subtitle={`Each clip's latest Resolve job (from the newest ${ITEM_JOBS} jobs). Presets that link as proxies are linked in Resolve by the job; a clip's rendered files are in its panel under Raw media.`}
        actions={
          <Button
            variant="primary"
            icon={<Send size={14} />}
            onClick={() => setCreating(true)}
            disabled={blocked !== null}
            title={blocked ?? undefined}
          >
            {selection.count ? `Send ${selection.count} clips to Resolve` : "Send to Resolve"}
          </Button>
        }
      />
      <ItemStats items={items} />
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
          {() => <ProxyMatrix clips={filter.shown} items={items} selection={selection} />}
        </QueryState>
      </div>
      {creating && (
        <NewJobModal selection={[...selection.selected]} onClose={() => setCreating(false)} />
      )}
    </div>
  );
}
