import { memo } from "react";
import { Info } from "lucide-react";
import type { Lookups } from "@/api/lookups";
import type { Clip } from "@/api/types";
import { HeaderCheckbox, RowCheckbox } from "@/components/list/Checkboxes";
import { StatusPill } from "@/components/ui/StatusPill";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { formatBytes, formatDuration, formatFps } from "@/lib/format";
import type { ClickModifiers } from "@/lib/selection";
import type { Selection } from "@/lib/useSelection";

const HEADERS = [
  "Clip",
  "Roll",
  "Start TC",
  "Dur",
  "Codec",
  "Res",
  "FPS",
  "Size",
  "Copies",
  "Status",
];

interface RowProps {
  clip: Clip;
  rollName: string;
  checked: boolean;
  onClick: (id: string, mods: ClickModifiers) => void;
  onOpen: (clip: Clip) => void;
}

// Memoised: a click re-renders only the rows whose `checked` changed, even with thousands of rows.
const ClipRow = memo(function ClipRow({ clip: c, rollName, checked, onClick, onOpen }: RowProps) {
  return (
    <Tr selected={checked} onClick={(e) => onClick(c.uuid, e)} onDoubleClick={() => onOpen(c)}>
      <Td>
        <RowCheckbox label={c.clip_name} checked={checked} onClick={(e) => onClick(c.uuid, e)} />
      </Td>
      <Td className="font-mono">{c.clip_name}</Td>
      <Td className="font-mono text-muted">{rollName}</Td>
      <Td className="font-mono text-muted">{c.start_tc ?? "—"}</Td>
      <Td className="tabular-nums text-muted">{formatDuration(c.duration_frames, c.fps)}</Td>
      <Td className="text-muted">{c.codec ?? "—"}</Td>
      <Td className="tabular-nums text-muted">{c.width ? `${c.width}×${c.height}` : "—"}</Td>
      <Td className="tabular-nums text-muted">{formatFps(c.fps)}</Td>
      <Td className="tabular-nums text-muted">{formatBytes(c.bytes)}</Td>
      <Td className="tabular-nums">{c.copies ?? "—"}</Td>
      <Td>
        <StatusPill status={c.status} />
      </Td>
      <Td>
        <button
          type="button"
          aria-label={`Details for ${c.clip_name}`}
          className="text-faint hover:text-fg"
          onClick={(e) => {
            e.stopPropagation();
            onOpen(c);
          }}
        >
          <Info size={13} />
        </button>
      </Td>
    </Tr>
  );
});

interface Props {
  clips: Clip[];
  lookups: Lookups;
  selection: Selection;
  /** Opens a clip's details (double-click a row, or its info button). */
  onOpen: (clip: Clip) => void;
}

export function ClipTable({ clips, lookups, selection, onOpen }: Props) {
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
            {HEADERS.map((h) => (
              <Th key={h}>{h}</Th>
            ))}
            <Th className="w-8" />
          </tr>
        </thead>
        <tbody>
          {clips.map((c) => (
            <ClipRow
              key={c.uuid}
              clip={c}
              rollName={lookups.roll(c.roll_uuid)?.name ?? "—"}
              checked={selection.selected.has(c.uuid)}
              onClick={selection.click}
              onOpen={onOpen}
            />
          ))}
        </tbody>
      </Table>
    </div>
  );
}
