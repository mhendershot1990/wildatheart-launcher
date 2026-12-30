import type { MountedVolume } from "../../../shared/bridge";
import type {
  CopyJob,
  Offload,
  OffloadDestination,
  OffloadIssue,
  WorkstationMount,
  CopyPlanLine,
} from "@/api/types";
import type { CommitOut, JobDetail, ScanSummary, TargetCheck } from "../../../shared/copyd";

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
    kind: "shuttle",
    capacity_bytes: 240e12,
    free_bytes: 96e12,
  },
];

const T = "2026-12-06T21:10:00Z";

const NAS = "/Volumes/WAH-RAID/Projects/WAH-2026-014";

export const planLine: CopyPlanLine = {
  action: "copy",
  targets: { [NAS]: "Footage/A/A003/A003_C001_1201XQ_001.R3D" },
};

const destination = (label: string, root: string, state: OffloadDestination["state"] = null) => ({
  label,
  path_template: null,
  destination_path: root.slice(root.lastIndexOf("/") + 1),
  absolute_destination_path: root,
  attempt: 1,
  state,
  copyd_destination_id: null,
});

export function copyJob(over: Partial<CopyJob> = {}): CopyJob {
  return {
    uuid: "cj-9",
    offload_uuid: "o-9",
    workflow: null,
    label: "By hand",
    status: "pending",
    verify_mode: "verified_with_source",
    extra_checksums: [],
    copyd_options: { verifyMode: "paranoid", hashAlgos: ["xxh64"] },
    planned_file_count: 8,
    planned_bytes: 800,
    copyd_job_id: null,
    to_locations: true,
    resolve_part: null,
    resolve_error: null,
    started_at: null,
    completed_at: null,
    destinations: [destination("NAS", NAS)],
    ...over,
  };
}

function offload(over: Partial<Offload>): Offload {
  return {
    uuid: "o-9",
    project_uuid: "p-001",
    roll_uuid: "r-a003",
    roll_name: "A003",
    camera_uuid: null,
    shoot_day_uuid: null,
    status: "pending",
    copy_rows: [],
    exclude: [],
    tags: {},
    source_root: "/Volumes/A003",
    is_reoffload: false,
    expected_file_count: 10,
    expected_bytes: 1000,
    planned_file_count: 10,
    planned_bytes: 1000,
    waiting_file_count: 0,
    created_at: T,
    jobs: [copyJob()],
    ...over,
  };
}

export const offloads: Offload[] = [
  offload({
    uuid: "o-3",
    roll_uuid: "r-c001",
    roll_name: "C001",
    status: "failed",
    jobs: [
      copyJob({
        uuid: "cj-3",
        status: "failed",
        copyd_job_id: "job-3",
        destinations: [
          destination("NAS", NAS, "completed"),
          destination("SHUTTLE_07", "/Volumes/SHUTTLE_07/WAH-2026-014", "failed"),
        ],
      }),
    ],
  }),
  offload({
    uuid: "o-2",
    roll_uuid: "r-a002",
    roll_name: "A002",
    status: "completed",
    jobs: [
      copyJob({
        uuid: "cj-2",
        status: "completed",
        planned_file_count: 10,
        resolve_part: "not_sent",
        resolve_error: "Some clips have no shoot day; set it first.",
      }),
    ],
  }),
  offload({
    uuid: "o-4",
    roll_uuid: "r-b001",
    roll_name: "B001",
    status: "copying",
    jobs: [copyJob({ uuid: "cj-4", status: "copying", label: "Camera card" })],
  }),
  // Two documents were never given a copy job.
  offload({
    uuid: "o-5",
    roll_uuid: "r-a001",
    roll_name: "A001",
    status: "completed",
    planned_file_count: 8,
    waiting_file_count: 2,
    jobs: [copyJob({ uuid: "cj-5", status: "completed" })],
  }),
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
    externalRef: "cj-9",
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
  source: "/Volumes/A003",
  nested: null,
};

/** A target check that found nothing at the destinations. */
export const noExisting = (offloadUuid: string): TargetCheck => ({
  offloadUuid,
  planned: 8,
  destinations: [
    {
      label: "NAS",
      root: "/Volumes/WAH-RAID/Projects/WAH-2026-014",
      checked: 8,
      identical: 0,
      different: 0,
      history: [],
      unreadable: 0,
    },
  ],
  existing: [],
  truncated: false,
});

export const commit: CommitOut = {
  offload: offload({ planned_file_count: 8, waiting_file_count: 2 }),
  card_format: "red",
  clip_count: 4,
  files_by_plan_state: { planned: 8, waiting: 2 },
  plan_pages: 1,
};
