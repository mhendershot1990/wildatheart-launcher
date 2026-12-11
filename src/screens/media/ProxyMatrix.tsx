import { memo } from "react";
import { Link2 } from "lucide-react";
import type { Clip, ProxyPreset } from "@/api/types";
import { HeaderCheckbox, RowCheckbox } from "@/components/list/Checkboxes";
import { Dot, StatusPill } from "@/components/ui/StatusPill";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { formatBytes } from "@/lib/format";
import type { ClickModifiers } from "@/lib/selection";
import { labelFor, toneFor } from "@/lib/status";
import type { Selection } from "@/lib/useSelection";

function ProxyCell({ clip, presetId }: { clip: Clip; presetId: string }) {
  const p = (clip.proxies ?? []).find((x) => x.preset === presetId);
  if (!p) return <span className="text-faint">—</span>;
  return (
    <span className="flex items-center gap-2">
      <StatusPill status={p.state} />
      {p.linked_in_resolve && (
        <span title="Linked in Resolve">
          <Link2 size={12} className="text-ok" />
        </span>
      )}
      {p.size_bytes && <span className="text-[11px] text-faint">{formatBytes(p.size_bytes)}</span>}
    </span>
  );
}

interface RowProps {
  clip: Clip;
  presets: ProxyPreset[];
  checked: boolean;
  onClick: (id: string, mods: ClickModifiers) => void;
}

// Memoised: a click re-renders only the rows whose `checked` changed.
const ProxyRow = memo(function ProxyRow({ clip: c, presets, checked, onClick }: RowProps) {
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
      {presets.map((p) => (
        <Td key={p.uuid}>
          <ProxyCell clip={c} presetId={p.uuid} />
        </Td>
      ))}
    </Tr>
  );
});

interface Props {
  clips: Clip[];
  presets: ProxyPreset[];
  selection: Selection;
}

export function ProxyMatrix({ clips, presets, selection }: Props) {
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
            {presets.map((p) => (
              <Th key={p.uuid}>{p.name}</Th>
            ))}
          </tr>
        </thead>
        <tbody>
          {clips.map((c) => (
            <ProxyRow
              key={c.uuid}
              clip={c}
              presets={presets}
              checked={selection.selected.has(c.uuid)}
              onClick={selection.click}
            />
          ))}
        </tbody>
      </Table>
    </div>
  );
}
