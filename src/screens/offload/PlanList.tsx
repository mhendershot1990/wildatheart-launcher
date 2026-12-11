import { memo, useCallback, useMemo } from "react";
import { HeaderCheckbox, RowCheckbox } from "@/components/list/Checkboxes";
import { FilterControls, SelectionSummary } from "@/components/list/ListToolbar";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import type { ClickModifiers } from "@/lib/selection";
import { labelFor } from "@/lib/status";
import { useListFilter, type Facet } from "@/lib/useListFilter";
import { useSelection, type Selection } from "@/lib/useSelection";
import type { PlanItem } from "./planItems";

const FILTERS = {
  text: (i: PlanItem) => i.search,
  facets: [
    { key: "action", allLabel: "All actions", value: (i) => i.action, display: labelFor },
    { key: "type", allLabel: "All types", value: (i) => i.assetType },
  ] satisfies Array<Facet<PlanItem>>,
};

interface RowProps {
  item: PlanItem;
  checked: boolean;
  /** Absent when the list is read-only. */
  onClick?: (id: string, mods: ClickModifiers) => void;
}

const PlanRow = memo(function PlanRow({ item, checked, onClick }: RowProps) {
  const click = onClick && ((e: ClickModifiers) => onClick(item.key, e));
  return (
    <Tr selected={click && checked} onClick={click}>
      {click && (
        <Td>
          <RowCheckbox label={item.key} checked={checked} onClick={click} />
        </Td>
      )}
      <Td className="font-mono break-all">{item.key}</Td>
      {item.clip !== null && <Td className="tabular-nums text-muted">{item.paths.length}</Td>}
      <Td className="text-muted">{labelFor(item.action)}</Td>
      <Td className="text-muted">{item.assetType}</Td>
    </Tr>
  );
});

function PlanTable({ items, selection }: { items: PlanItem[]; selection?: Selection }) {
  const grouped = items.some((i) => i.clip !== null);
  return (
    <div
      className="max-h-64 overflow-auto rounded-md border border-line focus:outline-none"
      tabIndex={selection ? 0 : undefined}
      onKeyDown={selection?.onKeyDown}
    >
      <Table>
        <thead>
          <tr>
            {selection && (
              <Th className="w-8">
                <HeaderCheckbox selection={selection} />
              </Th>
            )}
            <Th>{grouped ? "Clip / file" : "File"}</Th>
            {grouped && <Th>Files</Th>}
            <Th>Action</Th>
            <Th>Type</Th>
          </tr>
        </thead>
        <tbody>
          {items.map((i) => (
            <PlanRow
              key={i.key}
              item={i}
              checked={selection?.selected.has(i.key) ?? false}
              onClick={selection?.click}
            />
          ))}
        </tbody>
      </Table>
    </div>
  );
}

export interface PlanListProps {
  items: PlanItem[];
  /** Keys (PlanItem.key) of the rows left out of the copy. */
  excluded: ReadonlySet<string>;
  /** Called with the new excluded set. Omit for a read-only list (filtering only). */
  onExcludedChange?: (next: Set<string>) => void;
}

/** Filterable plan rows; every row is selected (copied) unless it's in `excluded`. */
export function PlanList({ items, excluded, onExcludedChange }: PlanListProps) {
  const filter = useListFilter(items, FILTERS);
  const allKeys = useMemo(() => items.map((i) => i.key), [items]);
  const shownKeys = useMemo(() => filter.shown.map((i) => i.key), [filter.shown]);
  const selected = useMemo(
    () => new Set(allKeys.filter((k) => !excluded.has(k))),
    [allKeys, excluded],
  );
  const onChange = useCallback(
    (next: Set<string>) => onExcludedChange?.(new Set(allKeys.filter((k) => !next.has(k)))),
    [allKeys, onExcludedChange],
  );
  const selection = useSelection({ visibleIds: shownKeys, selected, onChange });
  const selectable = onExcludedChange !== undefined;
  return (
    <div className="flex flex-col gap-2">
      <FilterControls filter={filter} placeholder="Filter files… (* and ? wildcards)" />
      {selectable && <SelectionSummary selection={selection} noun="to copy" />}
      <PlanTable items={filter.shown} selection={selectable ? selection : undefined} />
    </div>
  );
}
