import type { ReactNode } from "react";
import { ExternalLink, Link2, X } from "lucide-react";
import type { Lookups } from "@/api/lookups";
import { useClip } from "@/api/queries";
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

/** Rendered outputs per render preset, from GET /clips/{uuid}. */
function Proxies({ clip }: { clip: Clip }) {
  const detail = useClip(clip.uuid);
  if (detail.isPending) return <p className="text-xs text-faint">Loading…</p>;
  if (detail.isError) return <p className="text-xs text-err">Couldn't load this clip's proxies.</p>;
  const proxies = detail.data.proxies;
  if (proxies.length === 0) return <p className="text-xs text-faint">No proxies yet.</p>;
  return (
    <>
      {proxies.map((p) => (
        <div key={p.asset_uuid} className="flex items-center justify-between gap-2 py-1 text-xs">
          <span className="truncate" title={p.absolute_path ?? p.root_relative_path}>
            {p.render_preset_label}
          </span>
          <span className="flex items-center gap-1.5">
            {p.linked_in_resolve_at && (
              <span title="Linked as proxy in Resolve">
                <Link2 size={12} className="text-ok" />
              </span>
            )}
            <StatusPill status={p.status} />
          </span>
        </div>
      ))}
    </>
  );
}

// No launcher code opens a clip in an editor's Resolve: that is the Resolve plugin's job.
const OPEN_IN_RESOLVE_LATER =
  "Opening a clip in Resolve comes with the Resolve plugin (not built yet).";

export function ClipDetail({
  clip,
  lookups,
  onClose,
}: {
  clip: Clip;
  lookups: Lookups;
  onClose: () => void;
}) {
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
        <div>
          <Button icon={<ExternalLink size={14} />} disabled title={OPEN_IN_RESOLVE_LATER}>
            Open in Resolve
          </Button>
          <p className="mt-1 text-[11px] text-faint">{OPEN_IN_RESOLVE_LATER}</p>
        </div>
      </div>
    </aside>
  );
}
