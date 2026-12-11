import type { Lookups } from "@/api/lookups";
import type { Clip } from "@/api/types";
import { StatusPill } from "@/components/ui/StatusPill";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { formatBytes, formatDuration, formatFps } from "@/lib/format";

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
  lookups: Lookups;
  selected: Clip | null;
  onSelect: (clip: Clip) => void;
}

export function ClipTable({ clips, lookups, selected, onSelect }: Props) {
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
              <Td className="font-mono text-muted">{lookups.roll(c.roll_uuid)?.name ?? "—"}</Td>
              <Td className="font-mono text-muted">{c.start_tc ?? "—"}</Td>
              <Td className="tabular-nums text-muted">
                {formatDuration(c.duration_frames, c.fps)}
              </Td>
              <Td className="text-muted">{c.codec ?? "—"}</Td>
              <Td className="tabular-nums text-muted">
                {c.width ? `${c.width}×${c.height}` : "—"}
              </Td>
              <Td className="tabular-nums text-muted">{formatFps(c.fps)}</Td>
              <Td className="tabular-nums text-muted">{formatBytes(c.bytes)}</Td>
              <Td className="tabular-nums">{c.copies ?? "—"}</Td>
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
