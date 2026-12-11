import { useState } from "react";
import { Clapperboard, Link2, Sparkles } from "lucide-react";
import { bridge } from "@/api/client";
import { useBridgeAction } from "@/api/mutations";
import { useClips, usePresets } from "@/api/queries";
import type { Clip, ProxyPreset } from "@/api/types";
import { Button } from "@/components/ui/Button";
import { Search, Select } from "@/components/ui/Field";
import { PageHeader, Stat } from "@/components/ui/Panel";
import { QueryState } from "@/components/ui/QueryState";
import { Dot, StatusPill } from "@/components/ui/StatusPill";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { formatBytes } from "@/lib/format";
import { useProjectId } from "@/state/project";
import { NewJobModal } from "../transcode/NewJobModal";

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

interface MatrixProps {
  clips: Clip[];
  presets: ProxyPreset[];
  selected: Set<string>;
  onToggle: (id: string) => void;
}

function ProxyMatrix({ clips, presets, selected, onToggle }: MatrixProps) {
  return (
    <div className="rounded-lg border border-line bg-panel">
      <Table>
        <thead>
          <tr>
            <Th className="w-8" />
            <Th>Clip</Th>
            <Th>Source</Th>
            {presets.map((p) => (
              <Th key={p.uuid}>{p.name}</Th>
            ))}
          </tr>
        </thead>
        <tbody>
          {clips.map((c) => (
            <Tr key={c.uuid} selected={selected.has(c.uuid)} onClick={() => onToggle(c.uuid)}>
              <Td>
                <input
                  type="checkbox"
                  readOnly
                  checked={selected.has(c.uuid)}
                  className="accent-accent"
                />
              </Td>
              <Td className="font-mono">{c.clip_name}</Td>
              <Td>
                <span className="flex items-center gap-1.5 text-muted">
                  <Dot tone={c.status === "secured" ? "ok" : "warn"} />
                  {c.status}
                </span>
              </Td>
              {presets.map((p) => (
                <Td key={p.uuid}>
                  <ProxyCell clip={c} presetId={p.uuid} />
                </Td>
              ))}
            </Tr>
          ))}
        </tbody>
      </Table>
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
    <Select value={value} onChange={(e) => onChange(e.target.value)} className="h-7 w-48 text-xs">
      <option value="all">All presets</option>
      {presets.map((p) => (
        <option key={p.uuid} value={p.uuid}>
          {p.name}
        </option>
      ))}
    </Select>
  );
}

function useSelection() {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const toggle = (id: string) =>
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  return { selected, toggle };
}

export function Proxies() {
  const projectId = useProjectId();
  const clips = useClips(projectId);
  const presets = usePresets().data ?? [];
  const run = useBridgeAction();
  const [query, setQuery] = useState("");
  const [preset, setPreset] = useState("all");
  const { selected, toggle } = useSelection();
  const [creating, setCreating] = useState(false);
  const shownPresets = presets.filter((p) => preset === "all" || p.uuid === preset);
  const shown = (clips.data ?? []).filter((c) =>
    c.clip_name.toLowerCase().includes(query.toLowerCase()),
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="Proxies"
        subtitle="Proxy renders per clip and preset, and whether Resolve has them linked."
        actions={
          <>
            <Search value={query} onChange={setQuery} placeholder="Filter clips…" />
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
              {selected.size ? `Render ${selected.size} clips` : "Request proxies"}
            </Button>
          </>
        }
      />
      <ProxyStats clips={clips.data ?? []} />
      <div className="min-h-0 flex-1 overflow-auto px-6 pb-6">
        <QueryState
          query={clips}
          isEmpty={() => shown.length === 0}
          empty={{
            icon: <Clapperboard size={28} />,
            title: "No clips",
            body: "Clips appear here once rolls are offloaded.",
          }}
        >
          {() => (
            <ProxyMatrix
              clips={shown}
              presets={shownPresets}
              selected={selected}
              onToggle={toggle}
            />
          )}
        </QueryState>
      </div>
      {creating && <NewJobModal selection={[...selected]} onClose={() => setCreating(false)} />}
    </div>
  );
}
