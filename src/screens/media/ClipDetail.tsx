import { ExternalLink, FolderOpen, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { StatusPill } from "@/components/ui/StatusPill";
import { useNotWired } from "@/components/ui/Toast";
import { formatBytes, formatDuration } from "@/lib/format";
import { proxies, proxyPresets } from "@/mock/media";
import type { Clip } from "@/types/api";

function Meta({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3 py-1 text-xs">
      <span className="text-faint">{label}</span>
      <span className="truncate text-right tabular-nums">{value}</span>
    </div>
  );
}

export function ClipDetail({ clip, onClose }: { clip: Clip; onClose: () => void }) {
  const notWired = useNotWired();
  const clipProxies = proxies.filter((p) => p.clip === clip.uuid);
  return (
    <aside className="flex w-80 shrink-0 flex-col overflow-auto border-l border-line bg-panel">
      <div className="flex items-center border-b border-line px-4 py-2.5">
        <span className="font-semibold">Clip</span>
        <button
          type="button"
          onClick={onClose}
          className="ml-auto text-muted hover:text-fg"
          aria-label="Close"
        >
          <X size={15} />
        </button>
      </div>
      <div className="flex aspect-video items-center justify-center bg-black text-[11px] text-faint">
        Thumbnail (from proxy)
      </div>
      <div className="flex flex-col gap-4 p-4">
        <div>
          <div className="font-mono text-[13px] font-medium break-all">{clip.clip_name}</div>
          <div className="mt-2 flex gap-2">
            <StatusPill status={clip.status} />
            <StatusPill status={clip.metadata_status} label={`Metadata: ${clip.metadata_status}`} />
          </div>
        </div>
        <div className="divide-y divide-line/60">
          <Meta
            label="Roll / Camera / Day"
            value={`${clip.roll} · ${clip.camera} · D${String(clip.day_number).padStart(2, "0")}`}
          />
          <Meta label="Start TC" value={<span className="font-mono">{clip.start_tc}</span>} />
          <Meta label="Duration" value={formatDuration(clip.duration_frames, clip.fps)} />
          <Meta label="Codec" value={clip.codec} />
          <Meta label="Resolution" value={`${clip.width} × ${clip.height}`} />
          <Meta label="Frame rate" value={clip.fps} />
          <Meta label="Audio" value={`${clip.audio_channels} ch`} />
          <Meta label="Size" value={formatBytes(clip.bytes)} />
          <Meta label="Verified copies" value={clip.copies} />
        </div>
        <div>
          <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-faint">
            Proxies
          </div>
          {clipProxies.map((p) => (
            <div key={p.preset} className="flex items-center justify-between py-1 text-xs">
              <span>{proxyPresets.find((pr) => pr.uuid === p.preset)?.name}</span>
              <StatusPill status={p.state} />
            </div>
          ))}
        </div>
        <div className="flex flex-col gap-2">
          <Button icon={<FolderOpen size={14} />} onClick={notWired("Reveal in Finder")}>
            Reveal in Finder
          </Button>
          <Button icon={<ExternalLink size={14} />} onClick={notWired("Open in Resolve")}>
            Open in Resolve
          </Button>
        </div>
      </div>
    </aside>
  );
}
