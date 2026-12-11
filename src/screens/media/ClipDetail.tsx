import type { ReactNode } from "react";
import { ExternalLink, X } from "lucide-react";
import type { Lookups } from "@/api/lookups";
import { useBridgeAction } from "@/api/mutations";
import { usePresets } from "@/api/queries";
import { bridge } from "@/api/client";
import type { Clip } from "@/api/types";
import { Button } from "@/components/ui/Button";
import { StatusPill } from "@/components/ui/StatusPill";
import { dayLabel, formatBytes, formatDuration, formatFps } from "@/lib/format";

function Meta({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex justify-between gap-3 py-1 text-xs">
      <span className="text-faint">{label}</span>
      <span className="truncate text-right tabular-nums">{value ?? "—"}</span>
    </div>
  );
}

function Proxies({ clip }: { clip: Clip }) {
  const presets = usePresets().data ?? [];
  const proxies = clip.proxies ?? [];
  if (proxies.length === 0) return <p className="text-xs text-faint">No proxies yet.</p>;
  return (
    <>
      {proxies.map((p) => (
        <div key={p.preset} className="flex items-center justify-between py-1 text-xs">
          <span>{presets.find((pr) => pr.uuid === p.preset)?.name ?? "Preset"}</span>
          <StatusPill status={p.state} />
        </div>
      ))}
    </>
  );
}

export function ClipDetail({
  clip,
  lookups,
  onClose,
}: {
  clip: Clip;
  lookups: Lookups;
  onClose: () => void;
}) {
  const run = useBridgeAction();
  const where = [
    lookups.roll(clip.roll_uuid)?.name,
    lookups.camera(clip.camera_uuid)?.label,
    dayLabel(lookups.day(clip.shoot_day_uuid)?.day_number),
  ].join(" · ");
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
      <div className="flex flex-col gap-4 p-4">
        <div>
          <div className="font-mono text-[13px] font-medium break-all">{clip.clip_name}</div>
          <div className="mt-2 flex gap-2">
            <StatusPill status={clip.status} />
            <StatusPill status={clip.metadata_status} label={`Metadata: ${clip.metadata_status}`} />
          </div>
        </div>
        <div className="divide-y divide-line/60">
          <Meta label="Roll / Camera / Day" value={where} />
          <Meta
            label="Start TC"
            value={clip.start_tc && <span className="font-mono">{clip.start_tc}</span>}
          />
          <Meta label="Duration" value={formatDuration(clip.duration_frames, clip.fps)} />
          <Meta label="Codec" value={clip.codec} />
          <Meta label="Resolution" value={clip.width && `${clip.width} × ${clip.height}`} />
          <Meta label="Frame rate" value={formatFps(clip.fps)} />
          <Meta label="Audio" value={clip.audio_channels !== null && `${clip.audio_channels} ch`} />
          <Meta label="Size" value={formatBytes(clip.bytes)} />
          <Meta label="Verified copies" value={clip.copies ?? "—"} />
        </div>
        <div>
          <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-faint">
            Proxies
          </div>
          <Proxies clip={clip} />
        </div>
        <Button
          icon={<ExternalLink size={14} />}
          onClick={run(() => bridge().resolve.openClip(clip.uuid))}
        >
          Open in Resolve
        </Button>
      </div>
    </aside>
  );
}
