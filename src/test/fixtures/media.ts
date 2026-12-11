import type { CardFormat, Clip, ClipStatus, ProxyPreset, Roll, RollStatus } from "@/api/types";

function roll(name: string, day: number, format: CardFormat, status: RollStatus): Roll {
  return {
    uuid: `r-${name.toLowerCase()}`,
    project_uuid: "p-001",
    camera_uuid: `c-${name[0].toLowerCase()}`,
    shoot_day_uuid: `d-${day}`,
    name,
    volume_name: name,
    volume_uuid: null,
    media_serial: null,
    capacity_bytes: 2e12,
    card_format: format,
    status,
    secured_at: status === "secured" ? "2026-12-01T20:00:00Z" : null,
    created_at: "2026-12-01T18:00:00Z",
    version: 1,
  };
}

export const rolls: Roll[] = [
  roll("A001", 1, "red", "secured"),
  roll("B001", 1, "sony_xocn", "secured"),
  roll("A002", 2, "red", "secured"),
  roll("C001", 2, "braw", "has_issues"),
  roll("A003", 3, "red", "offloading"),
  roll("B002", 3, "sony_xocn", "registered"),
];

export const proxyPresets: ProxyPreset[] = [
  {
    uuid: "pp-1",
    name: "ProRes Proxy 1080",
    resolve_render_preset: "WAH_ProRes_Proxy_1080",
    codec: "Apple ProRes Proxy",
    width: 1920,
    height: 1080,
    output_template: "Proxies/{preset}/D{day:02}/{roll}/{clip}",
    is_default: true,
  },
  {
    uuid: "pp-2",
    name: "H.264 Review 720",
    resolve_render_preset: "WAH_H264_720_LUT",
    codec: "H.264",
    width: 1280,
    height: 720,
    output_template: "Proxies/{preset}/D{day:02}/{roll}/{clip}",
    is_default: false,
  },
];

const STATUS: Record<RollStatus, ClipStatus> = {
  secured: "secured",
  has_issues: "failed",
  offloading: "partial",
  registered: "registered",
};

function clip(r: Roll, i: number): Clip {
  const status = STATUS[r.status];
  return {
    uuid: `${r.uuid}-c${i}`,
    clip_name: `${r.name}_C00${i}_1201XQ`,
    roll_uuid: r.uuid,
    camera_uuid: r.camera_uuid,
    shoot_day_uuid: r.shoot_day_uuid,
    status,
    metadata_status: status === "secured" ? "extracted" : "pending",
    codec: "REDCODE RAW HQ",
    width: 8192,
    height: 4320,
    fps: "24000/1001",
    start_tc: `11:0${i}:00:00`,
    duration_frames: 1200 + i * 100,
    audio_channels: 4,
    copies: status === "secured" ? 2 : 1,
    bytes: 20e9 + i * 1e9,
    proxies:
      status === "secured"
        ? [
            {
              preset: "pp-1",
              state: "completed",
              path: `Proxies/${r.name}_C00${i}.mov`,
              size_bytes: 4e8,
              linked_in_resolve: true,
            },
          ]
        : [],
  };
}

export const clips: Clip[] = rolls
  .filter((r) => r.status !== "registered")
  .flatMap((r) => [1, 2, 3].map((i) => clip(r, i)));
