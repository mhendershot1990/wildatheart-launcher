import { memo } from "react";
import type { Lookups } from "@/api/lookups";
import type { Clip } from "@/api/types";
import { HeaderCheckbox, RowCheckbox } from "@/components/list/Checkboxes";
import { FilterControls, SelectionSummary } from "@/components/list/ListToolbar";
import { StatusPill } from "@/components/ui/StatusPill";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import type { ClickModifiers } from "@/lib/selection";
import { useListFilter } from "@/lib/useListFilter";
import { useSelection } from "@/lib/useSelection";
import { useClipFilterOptions, useClipIds } from "../media/clipFilters";
import { ClipsLoading } from "../media/ClipsLoading";

interface RowProps {
  clip: Clip;
  rollName: string;
  checked: boolean;
  onClick: (id: string, mods: ClickModifiers) => void;
}

const PickerRow = memo(function PickerRow({ clip: c, rollName, checked, onClick }: RowProps) {
  return (
    <Tr selected={checked} onClick={(e) => onClick(c.uuid, e)}>
      <Td>
        <RowCheckbox label={c.clip_name} checked={checked} onClick={(e) => onClick(c.uuid, e)} />
      </Td>
      <Td className="font-mono">{c.clip_name}</Td>
      <Td className="font-mono text-muted">{rollName}</Td>
      <Td className="text-muted">{c.codec ?? "—"}</Td>
      <Td>
        <StatusPill status={c.status} />
      </Td>
    </Tr>
  );
});

interface Props {
  clips: Clip[];
  lookups: Lookups;
  selected: ReadonlySet<string>;
  onChange: (next: Set<string>) => void;
}

/** Filterable, multi-select clip list for choosing what a transcode job renders. */
export function ClipPicker({ clips, lookups, selected, onChange }: Props) {
  const filter = useListFilter(clips, useClipFilterOptions(lookups, true));
  const selection = useSelection({ visibleIds: useClipIds(filter.shown), selected, onChange });
  return (
    <div className="flex flex-col gap-2">
      <FilterControls filter={filter}>
        <ClipsLoading />
      </FilterControls>
      <SelectionSummary selection={selection} />
      <div
        className="max-h-72 overflow-auto rounded-md border border-line focus:outline-none"
        tabIndex={0}
        onKeyDown={selection.onKeyDown}
      >
        <Table>
          <thead>
            <tr>
              <Th className="w-8">
                <HeaderCheckbox selection={selection} />
              </Th>
              <Th>Clip</Th>
              <Th>Roll</Th>
              <Th>Codec</Th>
              <Th>Status</Th>
            </tr>
          </thead>
          <tbody>
            {filter.shown.map((c) => (
              <PickerRow
                key={c.uuid}
                clip={c}
                rollName={lookups.roll(c.roll_uuid)?.name ?? "—"}
                checked={selection.selected.has(c.uuid)}
                onClick={selection.click}
              />
            ))}
          </tbody>
        </Table>
      </div>
    </div>
  );
}
