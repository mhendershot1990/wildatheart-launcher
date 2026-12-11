import type { MountedVolume } from "../../../shared/bridge";
import type { OffloadDetail, ProxyJob, RenderNode } from "@/api/types";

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

export const offloads: OffloadDetail[] = [
  {
    uuid: "o-3",
    roll_uuid: "r-c001",
    source_root: "/Volumes/C001",
    status: "failed",
    started_by: "Sam Rivera",
    started_at: "2026-12-06T21:10:00Z",
    expected_file_count: 64,
    expected_bytes: 198e9,
    destinations: [
      {
        label: "NAS",
        absolute_destination_path: "/Volumes/WAH-RAID/Projects/WAH-2026-014/Footage/D02/C/C001",
        attempt: 1,
        offshoot_transfer_id: "t-1",
        state: "Success",
        bytes_copied: 198e9,
      },
      {
        label: "SHUTTLE_07",
        absolute_destination_path: "/Volumes/SHUTTLE_07/WAH-2026-014/D02/C/C001",
        attempt: 1,
        offshoot_transfer_id: "t-2",
        state: "Failed",
        bytes_copied: 121e9,
      },
    ],
    issues: [
      {
        uuid: "i-1",
        kind: "transfer_failed",
        severity: "error",
        message: "Transfer failed: destination disconnected.",
        destination_label: "SHUTTLE_07",
        file_path: null,
        acknowledged_at: null,
      },
    ],
  },
  {
    uuid: "o-2",
    roll_uuid: "r-a002",
    source_root: "/Volumes/A002",
    status: "completed",
    started_by: "Jo Park",
    started_at: "2026-12-06T19:02:00Z",
    expected_file_count: 188,
    expected_bytes: 421e9,
    destinations: [],
    issues: [],
  },
];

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
