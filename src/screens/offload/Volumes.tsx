import { useState } from "react";
import {
  ArrowUpFromLine,
  HardDrive,
  Eject,
  RefreshCw,
  Server,
  MemoryStick,
  Usb,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/Panel";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { useNotWired } from "@/components/ui/Toast";
import { formatBytes } from "@/lib/format";
import { formatLabel } from "@/lib/status";
import { volumes } from "@/mock/offload";
import type { MountedVolume, VolumeKind } from "@/types/api";
import { OffloadWizard } from "./OffloadWizard";

const ICONS: Record<VolumeKind, React.ReactNode> = {
  card: <MemoryStick size={20} />,
  shuttle: <Usb size={20} />,
  nas: <Server size={20} />,
  internal: <HardDrive size={20} />,
};

const GROUPS: Array<{ kind: VolumeKind[]; title: string; hint: string }> = [
  { kind: ["card"], title: "Camera cards", hint: "Detected camera media ready to offload" },
  { kind: ["shuttle", "nas"], title: "Destinations", hint: "Shuttle drives and the NAS" },
  { kind: ["internal"], title: "Other volumes", hint: "" },
];

function VolumeCard({ v, onOffload }: { v: MountedVolume; onOffload: () => void }) {
  const notWired = useNotWired();
  const used = 1 - v.free_bytes / v.capacity_bytes;
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-line bg-panel p-4">
      <div className="flex items-start gap-3">
        <div className="flex size-10 items-center justify-center rounded-lg bg-raised text-muted">
          {ICONS[v.kind]}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="font-mono font-semibold">{v.name}</span>
            {v.detected_format && (
              <span className="rounded bg-info/12 px-1.5 text-[10.5px] text-info">
                {formatLabel(v.detected_format)}
              </span>
            )}
          </div>
          <div className="truncate font-mono text-[11px] text-faint">
            {v.mount_path} · {v.filesystem}
          </div>
        </div>
      </div>
      <div>
        <div className="mb-1 flex justify-between text-[11px] text-muted">
          <span>{formatBytes(v.capacity_bytes - v.free_bytes)} used</span>
          <span>
            {formatBytes(v.free_bytes)} free of {formatBytes(v.capacity_bytes)}
          </span>
        </div>
        <ProgressBar value={used} tone={used > 0.9 ? "bg-err" : "bg-line-strong"} />
      </div>
      {v.known_roll && (
        <p className="rounded-md bg-warn/10 px-2.5 py-1.5 text-[11px] text-warn">
          This card is already registered as roll {v.known_roll}. Offloading again creates a
          re-offload.
        </p>
      )}
      <div className="flex gap-2">
        {v.kind === "card" && (
          <Button
            variant="primary"
            size="sm"
            icon={<ArrowUpFromLine size={13} />}
            onClick={onOffload}
          >
            Offload…
          </Button>
        )}
        {v.kind !== "internal" && (
          <Button
            size="sm"
            variant="ghost"
            icon={<Eject size={13} />}
            onClick={notWired(`Eject ${v.name}`)}
          >
            Eject
          </Button>
        )}
      </div>
    </div>
  );
}

export function Volumes() {
  const notWired = useNotWired();
  const [source, setSource] = useState<MountedVolume | null>(null);
  return (
    <div className="flex-1 overflow-auto">
      <PageHeader
        title="Volumes"
        subtitle="Everything mounted on this workstation. Insert a card to offload it."
        actions={
          <Button icon={<RefreshCw size={14} />} onClick={notWired("Rescan volumes")}>
            Rescan
          </Button>
        }
      />
      <div className="flex flex-col gap-6 px-6 pb-6">
        {GROUPS.map((g) => (
          <section key={g.title}>
            <div className="mb-2 flex items-baseline gap-2">
              <h2 className="text-[13px] font-semibold">{g.title}</h2>
              <span className="text-xs text-faint">{g.hint}</span>
            </div>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-3">
              {volumes
                .filter((v) => g.kind.includes(v.kind))
                .map((v) => (
                  <VolumeCard key={v.id} v={v} onOffload={() => setSource(v)} />
                ))}
            </div>
          </section>
        ))}
      </div>
      {source && <OffloadWizard source={source} onClose={() => setSource(null)} />}
    </div>
  );
}
