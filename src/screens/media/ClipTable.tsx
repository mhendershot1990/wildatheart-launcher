import { StatusPill } from "@/components/ui/StatusPill";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { formatBytes, formatDuration } from "@/lib/format";
import type { Clip } from "@/types/api";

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

interface Props {
  clips: Clip[];
  selected: Clip | null;
  onSelect: (clip: Clip) => void;
}

export function ClipTable({ clips, selected, onSelect }: Props) {
  return (
    <div className="rounded-lg border border-line bg-panel">
      <Table>
        <thead>
          <tr>
            {HEADERS.map((h) => (
              <Th key={h}>{h}</Th>
            ))}
          </tr>
        </thead>
        <tbody>
          {clips.map((c) => (
            <Tr key={c.uuid} selected={selected?.uuid === c.uuid} onClick={() => onSelect(c)}>
              <Td className="font-mono">{c.clip_name}</Td>
              <Td className="font-mono text-muted">{c.roll}</Td>
              <Td className="font-mono text-muted">{c.start_tc}</Td>
              <Td className="tabular-nums text-muted">
                {formatDuration(c.duration_frames, c.fps)}
              </Td>
              <Td className="text-muted">{c.codec}</Td>
              <Td className="tabular-nums text-muted">
                {c.width}×{c.height}
              </Td>
              <Td className="tabular-nums text-muted">{c.fps}</Td>
              <Td className="tabular-nums text-muted">{formatBytes(c.bytes)}</Td>
              <Td className="tabular-nums">{c.copies}</Td>
              <Td>
                <StatusPill status={c.status} />
              </Td>
            </Tr>
          ))}
        </tbody>
      </Table>
    </div>
  );
}
