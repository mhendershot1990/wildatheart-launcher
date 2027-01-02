import type { SessionInfo } from "../../shared/bridge";
import type { JobDetail } from "../../shared/copyd";
import type { Health, StorageRoot, Workstation } from "@/api/types";

const T = "2026-12-01T09:00:00Z";

export const session: SessionInfo = {
  expires_at: "2099-01-01T00:00:00Z",
  must_change_password: false,
  user: {
    uuid: "u-01",
    username: "dit.sam",
    display_name: "Sam Rivera",
    email: null,
    role: "producer",
    is_active: true,
    must_change_password: false,
    last_login_at: T,
    created_at: T,
    version: 1,
  },
};

export const health: Health = { version: "0.1.0", db_ok: true, min_client_version: "0.1.0" };

export const storageRoots: StorageRoot[] = [
  { uuid: "l-1", key: "nas", label: "NAS" },
  { uuid: "l-2", key: "cloud", label: "Cloud" },
];

export const workstation: Workstation = {
  uuid: "w-9",
  display_name: "DIT-CART",
  mounts: [{ storage_root_key: "nas", mount_path: "/Volumes/NAS" }],
};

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
    destinations: [],
    ...overrides,
  };
}
