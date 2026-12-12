import { useCallback, useState } from "react";
import { Film, Send } from "lucide-react";
import { useLookups } from "@/api/lookups";
import { useClips, useRolls } from "@/api/queries";
import type { Clip } from "@/api/types";
import { FilterControls, SelectionSummary } from "@/components/list/ListToolbar";
import { Button } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/Panel";
import { QueryState } from "@/components/ui/QueryState";
import { formatBytes } from "@/lib/format";
import { useListFilter } from "@/lib/useListFilter";
import { useSelection } from "@/lib/useSelection";
import { useProjectId } from "@/state/project";
import { NewJobModal } from "../transcode/NewJobModal";
import { useSendBlocked } from "../transcode/sendGate";
import { ClipDetail } from "./ClipDetail";
import { ClipTable } from "./ClipTable";
import { useClipFilterOptions, useClipIds } from "./clipFilters";
import { RollTree, type RollFilter } from "./RollTree";
import { ClipsLoading } from "./ClipsLoading";

const NO_CLIPS: Clip[] = [];

function inFolder(c: Clip, f: RollFilter): boolean {
  if (f.day !== undefined && c.shoot_day_uuid !== f.day) return false;
  if (f.camera !== undefined && c.camera_uuid !== f.camera) return false;
  return !f.roll || c.roll_uuid === f.roll;
}

/** "N clips · size", leaving the size out while the server's list rows don't carry it. */
function clipsSubtitle(clips: Clip[]): string {
  const sizes = clips.map((c) => c.bytes).filter((b): b is number => b !== undefined);
  if (sizes.length === 0) return `${clips.length} clips`;
  return `${clips.length} clips · ${formatBytes(sizes.reduce((sum, b) => sum + b, 0))}`;
}

/** The clip list's filters (roll tree + text + facets) and its selection. */
function useRawMediaList(projectId: string) {
  const clips = useClips(projectId);
  const lookups = useLookups(projectId);
  const [folder, setFolder] = useState<RollFilter>({});
  const extra = useCallback((c: Clip) => inFolder(c, folder), [folder]);
  const options = useClipFilterOptions(lookups, false);
  const filter = useListFilter(clips.data ?? NO_CLIPS, { ...options, extra });
  const selection = useSelection({ visibleIds: useClipIds(filter.shown) });
  const clearAll = () => {
    filter.clear();
    setFolder({});
  };
  const active = filter.active || folder.day !== undefined;
  return { clips, lookups, folder, setFolder, filter, selection, clearAll, active };
}

export function RawMedia() {
  const projectId = useProjectId();
  const rolls = useRolls(projectId);
  const list = useRawMediaList(projectId);
  const { clips, lookups, filter, selection } = list;
  const [open, setOpen] = useState<Clip | null>(null);
  const [requesting, setRequesting] = useState(false);
  const blocked = useSendBlocked();

  return (
    <div className="flex min-h-0 flex-1">
      <div className="w-60 shrink-0 overflow-auto border-r border-line">
        <RollTree
          rolls={rolls.data ?? []}
          lookups={lookups}
          value={list.folder}
          onChange={list.setFolder}
        />
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <PageHeader
          title="Raw media"
          subtitle={clipsSubtitle(filter.shown)}
          actions={
            <Button
              icon={<Send size={14} />}
              onClick={() => setRequesting(true)}
              disabled={blocked !== null}
              title={blocked ?? undefined}
            >
              {selection.count ? `Send ${selection.count} to Resolve` : "Send to Resolve"}
            </Button>
          }
        />
        <div className="flex flex-wrap items-center justify-between gap-2 px-6 pb-3">
          <FilterControls filter={filter} active={list.active} onClear={list.clearAll}>
            <ClipsLoading />
          </FilterControls>
          <SelectionSummary selection={selection} />
        </div>
        <div className="min-h-0 flex-1 overflow-auto px-6 pb-6">
          <QueryState
            query={clips}
            isEmpty={() => filter.shown.length === 0}
            empty={{
              icon: <Film size={28} />,
              title: "No clips",
              body: "Nothing matches these filters, or no roll has been offloaded yet.",
            }}
          >
            {() => (
              <ClipTable
                clips={filter.shown}
                lookups={lookups}
                selection={selection}
                onOpen={setOpen}
              />
            )}
          </QueryState>
        </div>
      </div>
      {open && <ClipDetail clip={open} lookups={lookups} onClose={() => setOpen(null)} />}
      {requesting && (
        <NewJobModal selection={[...selection.selected]} onClose={() => setRequesting(false)} />
      )}
    </div>
  );
}
