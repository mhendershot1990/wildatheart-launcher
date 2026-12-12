import { memo } from "react";
import type { ResolveJobItem } from "@/api/resolveTypes";
import type { Clip } from "@/api/types";
import { HeaderCheckbox, RowCheckbox } from "@/components/list/Checkboxes";
import { Dot, StatusPill } from "@/components/ui/StatusPill";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import type { ClickModifiers } from "@/lib/selection";
import { labelFor, toneFor } from "@/lib/status";
import type { Selection } from "@/lib/useSelection";

export type LatestItems = ReadonlyMap<string, ResolveJobItem>;

function JobCell({ item }: { item: ResolveJobItem | undefined }) {
  if (!item) return <span className="text-faint">—</span>;
  const notes = [...item.flags.map((f) => f.replaceAll("_", " ")), item.error].filter(Boolean);
  return (
    <span className="flex items-center gap-2">
      <StatusPill status={item.status} />
      {notes.length > 0 && <span className="text-[11px] text-faint">{notes.join(" · ")}</span>}
    </span>
  );
}

interface RowProps {
  clip: Clip;
  item: ResolveJobItem | undefined;
  checked: boolean;
  onClick: (id: string, mods: ClickModifiers) => void;
}

// Memoised: a click re-renders only the rows whose `checked` changed.
const ProxyRow = memo(function ProxyRow({ clip: c, item, checked, onClick }: RowProps) {
  return (
    <Tr selected={checked} onClick={(e) => onClick(c.uuid, e)}>
      <Td>
        <RowCheckbox label={c.clip_name} checked={checked} onClick={(e) => onClick(c.uuid, e)} />
      </Td>
      <Td className="font-mono">{c.clip_name}</Td>
      <Td>
        <span className="flex items-center gap-1.5 text-muted">
          <Dot tone={toneFor(c.status)} />
          {labelFor(c.status)}
        </span>
      </Td>
      <Td>
        <JobCell item={item} />
      </Td>
    </Tr>
  );
});

interface Props {
  clips: Clip[];
  items: LatestItems;
  selection: Selection;
}

/** Clips with their latest Resolve job item (status, flags such as no_timecode, error). */
export function ProxyMatrix({ clips, items, selection }: Props) {
  return (
    <div
      className="rounded-lg border border-line bg-panel focus:outline-none"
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
            <Th>Source</Th>
            <Th>Latest Resolve job</Th>
          </tr>
        </thead>
        <tbody>
          {clips.map((c) => (
            <ProxyRow
              key={c.uuid}
              clip={c}
              item={items.get(c.uuid)}
              checked={selection.selected.has(c.uuid)}
              onClick={selection.click}
            />
          ))}
        </tbody>
      </Table>
    </div>
  );
}
