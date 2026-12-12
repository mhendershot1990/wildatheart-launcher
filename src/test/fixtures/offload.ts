import type { MountedVolume } from "../../../shared/bridge";
import type {
  Offload,
  OffloadIssue,
  PlanLine,
  ProxyJob,
  RenderNode,
  WorkstationMount,
} from "@/api/types";
import type { CommitOut, JobDetail, ScanSummary } from "../../../shared/copyd";

export const volumes: MountedVolume[] = [
  {
    name: "A003",
    mount_path: "/Volumes/A003",
    kind: "card",
    capacity_bytes: 2e12,
    free_bytes: 1.48e12,
    detected_format: "red",
  },
  {
    name: "SHUTTLE_07",
    mount_path: "/Volumes/SHUTTLE_07",
    kind: "shuttle",
    capacity_bytes: 8e12,
    free_bytes: 3.2e12,
  },
  {
    name: "WAH-RAID",
    mount_path: "/Volumes/WAH-RAID",
    kind: "nas",
    capacity_bytes: 240e12,
    free_bytes: 96e12,
  },
];

const T = "2026-12-06T21:10:00Z";

export const offloads: Offload[] = [
  {
    uuid: "o-3",
    project_uuid: "p-001",
    roll_uuid: "r-c001",
    roll_name: "C001",
    camera_uuid: null,
    shoot_day_uuid: null,
    layout: "rules",
    as_is_folder: null,
    exclude: [],
    source_root: "/Volumes/C001",
    status: "failed",
    is_reoffload: false,
    expected_file_count: 64,
    expected_bytes: 198e9,
    planned_file_count: 64,
    planned_bytes: 198e9,
    copy_job_id: "job-3",
    started_at: T,
    completed_at: null,
    created_at: T,
    destinations: [
      {
        label: "NAS",
        destination_path: "Footage/D02/C/C001",
        absolute_destination_path: "/Volumes/WAH-RAID/Projects/WAH-2026-014/Footage/D02/C/C001",
        attempt: 1,
        state: "completed",
        copy_destination_id: "d-1",
      },
      {
        label: "SHUTTLE_07",
        destination_path: "Footage/D02/C/C001",
        absolute_destination_path: "/Volumes/SHUTTLE_07/WAH-2026-014/Footage/D02/C/C001",
        attempt: 1,
        state: "failed",
        copy_destination_id: "d-2",
      },
    ],
  },
  {
    uuid: "o-2",
    project_uuid: "p-001",
    roll_uuid: "r-a002",
    roll_name: "A002",
    camera_uuid: null,
    shoot_day_uuid: null,
    layout: "rules",
    as_is_folder: null,
    exclude: [],
    source_root: "/Volumes/A002",
    status: "completed",
    is_reoffload: false,
    expected_file_count: 188,
    expected_bytes: 421e9,
    planned_file_count: 188,
    planned_bytes: 421e9,
    copy_job_id: "job-2",
    started_at: "2026-12-06T19:02:00Z",
    completed_at: "2026-12-06T19:40:00Z",
    created_at: "2026-12-06T19:02:00Z",
    destinations: [],
  },
  {
    uuid: "o-4",
    project_uuid: "p-001",
    roll_uuid: "r-b001",
    roll_name: "B001",
    camera_uuid: null,
    shoot_day_uuid: null,
    layout: "rules",
    as_is_folder: null,
    exclude: [],
    source_root: "/Volumes/B001",
    status: "copying",
    is_reoffload: false,
    expected_file_count: 10,
    expected_bytes: 1000,
    planned_file_count: 10,
    planned_bytes: 1000,
    copy_job_id: "job-4",
    started_at: T,
    completed_at: null,
    created_at: T,
    destinations: [],
  },
];

export const issues: Record<string, OffloadIssue[]> = {
  "o-3": [
    {
      uuid: "i-1",
      kind: "transfer_failed",
      severity: "error",
      message: "Transfer failed: destination disconnected.",
      details_json: { destination: "SHUTTLE_07" },
      detected_at: T,
      acknowledged_at: null,
      resolved_at: null,
      resolution: null,
      resolution_note: null,
    },
  ],
};

export const mounts: WorkstationMount[] = [
  { storage_root_key: "nas", mount_path: "/Volumes/WAH-RAID" },
];

export function job(overrides: Partial<JobDetail> = {}): JobDetail {
  return {
    jobId: "job-9",
    label: "A003",
    state: "running",
    mode: "offload",
    sourcePath: "/Volumes/A003",
    bytesTotal: 1000,
    bytesDone: 0,
    filesTotal: 10,
    filesDone: 0,
    hashAlgos: ["xxh64"],
    verifyMode: "standard",
    maxRetries: 3,
    createdAt: T,
    externalRef: "o-9",
    destinations: [],
    ...overrides,
  };
}

export const scanSummary: Omit<ScanSummary, "scanId"> = {
  fileCount: 10,
  totalBytes: 1000,
  clipCount: 2,
  isCameraCard: true,
  kinds: { video: 2 },
  vendor: "RED",
  reelName: "A003",
};

export const commit: CommitOut = {
  offload: {
    uuid: "o-9",
    project_uuid: "p-001",
    roll_uuid: "r-a003",
    roll_name: "A003",
    status: "pending",
    source_root: "/Volumes/A003",
    copy_job_id: null,
    destinations: [
      {
        label: "NAS",
        destination_path: "Footage/D01/A/A003",
        absolute_destination_path: "/Volumes/WAH-RAID/Projects/WAH-2026-014/Footage/D01/A/A003",
        attempt: 1,
        state: null,
        copy_destination_id: null,
      },
    ],
  },
  card_format: "red",
  clip_count: 2,
  files_by_plan_state: { planned: 8, not_planned: 2 },
  plan_pages: 1,
};

export const proxyJobs: ProxyJob[] = [
  {
    uuid: "j-7",
    preset_uuid: "pp-1",
    status: "rendering",
    priority: 10,
    requested_by: "Mara Ellis",
    claimed_by: "RENDER-02",
    created_at: "2026-12-07T18:55:00Z",
    items: { total: 48, completed: 31, failed: 0, skipped: 0 },
    progress: 0.66,
    error: null,
  },
  {
    uuid: "j-6",
    preset_uuid: "pp-2",
    status: "queued",
    priority: 5,
    requested_by: "Lee Chen",
    claimed_by: null,
    created_at: "2026-12-07T18:58:00Z",
    items: { total: 120, completed: 0, failed: 0, skipped: 0 },
    progress: 0,
    error: null,
  },
];

export const renderNodes: RenderNode[] = [
  {
    uuid: "w-1",
    display_name: "RENDER-01",
    last_seen_at: "2026-12-07T19:00:00Z",
    current_job: null,
  },
  {
    uuid: "w-2",
    display_name: "RENDER-02",
    last_seen_at: "2026-12-07T19:00:00Z",
    current_job: "j-7",
  },
];

/** GET /offloads/o-9/plan: the committed plan behind `commit` (8 to copy, 2 skipped). */
export const planLines: PlanLine[] = [
  ...[1, 2, 3, 4].flatMap((i) =>
    ["R3D", "RMD"].map((ext): PlanLine => ({
      path: `A003/A003_C00${i}_1201XQ.RDC/A003_C00${i}_1201XQ_001.${ext}`,
      clip: null,
      action: "copy",
      asset_type: ext === "R3D" ? "red_r3d" : "red_rmd",
      target_folder: "Footage/D01/A/A003",
      target: null,
    })),
  ),
  ...["._DS_Store", "System/index.db"].map((path): PlanLine => ({
    path,
    clip: null,
    action: "skip",
    asset_type: "junk",
    target_folder: null,
    target: null,
  })),
];
