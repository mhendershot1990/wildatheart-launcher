import type { ResolveLocalStatus } from "../../../shared/bridge";
import type {
  RenderPreset,
  ResolveJob,
  ResolveJobDetail,
  ResolveProject,
  Workstation,
  WaitingPart,
} from "@/api/resolveTypes";
import type { ClipDetail } from "@/api/types";
import { clips } from "./media";
import { mounts } from "./offload";

// Shapes as wah-server sends them (captured from `wah-server dev-seed` on port 8006).

export const presets: RenderPreset[] = [
  {
    uuid: "rp-1",
    key: "proxy_lucidlink",
    label: "Proxy on LucidLink",
    resolve_preset_name: "WAH Proxy",
    preset_file_name: null,
    preset_file_sha256: null,
    archived_at: null,
    version: 1,
  },
];

export const resolveProjects: ResolveProject[] = [
  {
    uuid: "rpj-1",
    project_uuid: "p-001",
    key: "main",
    label: "Main",
    kind: "local",
    is_main: true,
    project_name: "{project_code}_{title}",
    archived_at: null,
  },
];

/** This launcher's workstation (settings.workstationId "w-9") and another render node. */
export const workstations: Workstation[] = [
  {
    uuid: "w-9",
    hostname: "dit-cart.local",
    display_name: "DIT-CART",
    mounts,
    is_render_node: true,
    last_seen_at: "2026-12-07T19:00:00Z",
    version: 1,
  },
  {
    uuid: "w-2",
    hostname: "render-02.local",
    display_name: "RENDER-02",
    mounts: [],
    is_render_node: true,
    last_seen_at: "2026-12-07T19:00:00Z",
    version: 1,
  },
];

function job(over: Partial<ResolveJob>): ResolveJob {
  return {
    uuid: "rj-1",
    project_uuid: "p-001",
    project_code: "NL",
    shoot_day_uuid: "d-1",
    day_number: 1,
    session: "01",
    day_date: "2026-12-01",
    workflow_uuid: "wf-proxies",
    workflow_label: "Proxies",
    resolve_project_key: "main",
    target: "workstation",
    target_workstation_uuid: "w-9",
    target_user_uuid: null,
    status: "queued",
    current_step: null,
    steps: [
      { index: 0, type: "open_project", status: "pending", options: {}, message: null },
      { index: 1, type: "import", status: "pending", options: {}, message: null },
      { index: 2, type: "render", status: "pending", options: {}, message: null },
    ],
    audio_sources: null,
    primary_recorder: null,
    queue_position: 1,
    attempts: 0,
    max_attempts: 3,
    lease_expires_at: null,
    claimed_by_workstation_uuid: null,
    worker_kind: null,
    resolve_version: null,
    started_at: null,
    completed_at: null,
    error: null,
    created_at: "2026-12-07T18:58:00Z",
    item_counts: { queued: 3 },
    ...over,
  };
}

export const resolveJobs: ResolveJob[] = [
  job({
    uuid: "rj-2",
    day_number: 2,
    session: "02",
    shoot_day_uuid: "d-2",
    status: "running",
    current_step: 2,
    claimed_by_workstation_uuid: "w-2",
    worker_kind: "headless",
    resolve_version: "20.2.0.13",
    started_at: "2026-12-07T19:00:00Z",
    item_counts: { completed: 2, running: 1, queued: 3 },
  }),
  job({ uuid: "rj-1", queue_position: 2 }),
  job({ uuid: "rj-3", queue_position: 3, workflow_uuid: null, workflow_label: null }),
  job({ uuid: "rj-0", status: "completed", item_counts: { completed: 4 } }),
];

/** GET /resolve-jobs/rj-2: A002 clip 1 rendered, clip 2 flagged. */
export const jobDetails: Record<string, ResolveJobDetail> = {
  "rj-2": {
    ...resolveJobs[0],
    items: [1, 2].map((i) => ({
      uuid: `ji-${i}`,
      clip_uuid: `r-a002-c${i}`,
      clip_name: `A002_C00${i}_1201XQ`,
      role: "video" as const,
      roll: "A002",
      camera: "A",
      recorder: null,
      status: i === 1 ? ("completed" as const) : ("running" as const),
      progress: i === 1 ? 1 : 0.4,
      flags: i === 2 ? ["no_audio_match"] : [],
      error: null,
    })),
  },
  "rj-1": { ...resolveJobs[1], items: [] },
  "rj-3": { ...resolveJobs[2], items: [] },
  "rj-0": { ...resolveJobs[3], items: [] },
};

/** GET /clips/{uuid}: list rows plus rendered proxies (A002_C001 has one, linked). */
export function clipDetail(uuid: string): ClipDetail | undefined {
  const row = clips.find((c) => c.uuid === uuid);
  if (!row) return undefined;
  const proxies =
    uuid === "r-a002-c1"
      ? [
          {
            render_preset: "rp-1",
            render_preset_key: "proxy_lucidlink",
            render_preset_label: "Proxy on LucidLink",
            asset_uuid: "as-1",
            status: "written" as const,
            storage_root: "lucid",
            relative_path: "PROXIES/A002/A002_C001_1201XQ.mov",
            root_relative_path: "NL/PROXIES/A002/A002_C001_1201XQ.mov",
            absolute_path: "/Volumes/LucidLink/NL/PROXIES/A002/A002_C001_1201XQ.mov",
            size_bytes: 4e8,
            linked_in_resolve_at: "2026-12-07T19:05:00Z",
          },
        ]
      : [];
  return { ...row, proxies };
}

/** resolve:status on a Mac where everything is in place. */
export const resolveReady: ResolveLocalStatus = {
  checkedAt: "2026-12-07T19:00:00Z",
  appPath: "/Applications/DaVinci Resolve/DaVinci Resolve.app",
  installed: true,
  version: "20.2.0",
  build: "20.2.00013",
  running: true,
  headless: false,
  scripting: { state: "on", mode: 2, file: "/Users/dit/Library/Preferences/config.dat" },
  workerRunning: true,
};

export const resolveWaiting: WaitingPart[] = [
  {
    copy_job_uuid: "cj-4",
    offload_uuid: "o-4",
    roll: "A004",
    project_uuid: "p-001",
    project_code: "WAH-2026-014",
    workflow_label: "Card to proxies",
  },
];
