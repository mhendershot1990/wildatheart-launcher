import type { Clip, ClipStatus, ProxyPreset, ProxyRecord, ProxyState, Roll } from "@/types/api";

export const rolls: Roll[] = [
  {
    uuid: "r-a001",
    name: "A001",
    camera: "A",
    day_number: 1,
    card_format: "red",
    status: "secured",
    file_count: 214,
    bytes: 486e9,
  },
  {
    uuid: "r-b001",
    name: "B001",
    camera: "B",
    day_number: 1,
    card_format: "sony_xocn",
    status: "secured",
    file_count: 96,
    bytes: 312e9,
  },
  {
    uuid: "r-a002",
    name: "A002",
    camera: "A",
    day_number: 2,
    card_format: "red",
    status: "secured",
    file_count: 188,
    bytes: 421e9,
  },
  {
    uuid: "r-c001",
    name: "C001",
    camera: "C",
    day_number: 2,
    card_format: "braw",
    status: "has_issues",
    file_count: 64,
    bytes: 198e9,
  },
  {
    uuid: "r-a003",
    name: "A003",
    camera: "A",
    day_number: 3,
    card_format: "red",
    status: "offloading",
    file_count: 240,
    bytes: 512e9,
  },
  {
    uuid: "r-b002",
    name: "B002",
    camera: "B",
    day_number: 3,
    card_format: "sony_xocn",
    status: "registered",
    file_count: 0,
    bytes: 0,
  },
];

const CODEC: Record<string, { codec: string; w: number; h: number }> = {
  A: { codec: "REDCODE RAW HQ", w: 8192, h: 4320 },
  B: { codec: "X-OCN LT", w: 8640, h: 4556 },
  C: { codec: "Blackmagic RAW 5:1", w: 6048, h: 4032 },
};

function clipStatusFor(roll: Roll, i: number): ClipStatus {
  if (roll.status === "secured") return "secured";
  if (roll.status === "has_issues") return i === 3 ? "failed" : "secured";
  if (roll.status === "offloading") return i < 4 ? "partial" : "copying";
  return "registered";
}

function makeClips(roll: Roll): Clip[] {
  const spec = CODEC[roll.camera];
  return Array.from({ length: 8 }, (_, i) => {
    const status = clipStatusFor(roll, i);
    return {
      uuid: `${roll.uuid}-c${i + 1}`,
      roll: roll.name,
      camera: roll.camera,
      day_number: roll.day_number,
      clip_name: `${roll.name}_C${String(i + 1).padStart(3, "0")}_1201${(7 + i).toString(36).toUpperCase()}Q`,
      status,
      metadata_status: status === "secured" ? "extracted" : "pending",
      codec: spec.codec,
      width: spec.w,
      height: spec.h,
      fps: "23.976",
      start_tc: `1${roll.day_number}:${String(10 + i * 3).padStart(2, "0")}:${String((i * 17) % 60).padStart(2, "0")}:00`,
      duration_frames: 900 + i * 311,
      audio_channels: roll.camera === "C" ? 2 : 4,
      copies: status === "secured" ? 2 : status === "partial" ? 1 : 0,
      bytes: 18e9 + i * 3.1e9,
    };
  });
}

export const clips: Clip[] = rolls.filter((r) => r.file_count > 0).flatMap(makeClips);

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
  {
    uuid: "pp-3",
    name: "DNxHR LB 1080",
    resolve_render_preset: "WAH_DNxHR_LB_1080",
    codec: "Avid DNxHR LB",
    width: 1920,
    height: 1080,
    output_template: "Proxies/{preset}/D{day:02}/{roll}/{clip}",
    is_default: false,
  },
];

function proxyStateFor(clip: Clip, presetIndex: number, i: number): ProxyState {
  if (clip.status !== "secured") return "none";
  if (presetIndex === 2) return "none";
  if (clip.roll === "A002" && presetIndex === 0) return i % 3 === 0 ? "rendering" : "queued";
  if (clip.roll === "C001" && i === 5) return "failed";
  return presetIndex === 1 && clip.day_number > 1 ? "none" : "completed";
}

export const proxies: ProxyRecord[] = clips.flatMap((clip, i) =>
  proxyPresets.map((preset, p) => {
    const state = proxyStateFor(clip, p, i);
    return {
      clip: clip.uuid,
      preset: preset.uuid,
      state,
      path:
        state === "completed"
          ? `Proxies/${preset.name}/D0${clip.day_number}/${clip.roll}/${clip.clip_name}.mov`
          : undefined,
      size_bytes: state === "completed" ? 420e6 + i * 9e6 : undefined,
      linked_in_resolve: state === "completed" && p === 0,
    };
  }),
);
