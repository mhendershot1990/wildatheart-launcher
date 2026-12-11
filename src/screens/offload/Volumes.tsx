import { useState, type ReactNode } from "react";
import {
  ArrowUpFromLine,
  Eject,
  FolderInput,
  HardDrive,
  MemoryStick,
  RefreshCw,
  Server,
  Usb,
} from "lucide-react";
import { bridge } from "@/api/client";
import { useEjectVolume } from "@/api/mutations";
import { useVolumes } from "@/api/queries";
import { Button } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/Panel";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { QueryState } from "@/components/ui/QueryState";
import { formatBytes } from "@/lib/format";
import { formatLabel } from "@/lib/status";
import type { MountedVolume, VolumeKind } from "../../../shared/bridge";
import { EngineBanner } from "./EngineBanner";
import { OffloadWizard } from "./OffloadWizard";
import { sourceFromFolder, sourceFromVolume, type OffloadSource } from "./registration";

const ICONS: Record<VolumeKind, ReactNode> = {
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
  const eject = useEjectVolume();
  const used = v.capacity_bytes ? 1 - v.free_bytes / v.capacity_bytes : 0;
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
          <div className="truncate font-mono text-[11px] text-faint">{v.mount_path}</div>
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
            onClick={() => eject.mutate(v.mount_path)}
          >
            Eject
          </Button>
        )}
      </div>
    </div>
  );
}

export function Volumes() {
  const volumes = useVolumes();
  const [source, setSource] = useState<OffloadSource | null>(null);
  const chooseFolder = async () => {
    const folder = await bridge().shell.chooseFolder();
    if (folder) setSource(sourceFromFolder(folder));
  };
  return (
    <div className="flex-1 overflow-auto">
      <PageHeader
        title="Volumes"
        subtitle="Everything mounted on this workstation. Insert a card to offload it."
        actions={
          <>
            <Button icon={<FolderInput size={14} />} onClick={() => void chooseFolder()}>
              Offload a folder…
            </Button>
            <Button icon={<RefreshCw size={14} />} onClick={() => void volumes.refetch()}>
              Rescan
            </Button>
          </>
        }
      />
      <EngineBanner />
      <QueryState query={volumes}>
        {(rows) => (
          <div className="flex flex-col gap-6 px-6 pb-6">
            {GROUPS.map((g) => {
              const group = rows.filter((v) => g.kind.includes(v.kind));
              if (group.length === 0) return null;
              return (
                <section key={g.title}>
                  <div className="mb-2 flex items-baseline gap-2">
                    <h2 className="text-[13px] font-semibold">{g.title}</h2>
                    <span className="text-xs text-faint">{g.hint}</span>
                  </div>
                  <div className="grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-3">
                    {group.map((v) => (
                      <VolumeCard
                        key={v.mount_path}
                        v={v}
                        onOffload={() => setSource(sourceFromVolume(v))}
                      />
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </QueryState>
      {source && <OffloadWizard source={source} onClose={() => setSource(null)} />}
    </div>
  );
}
