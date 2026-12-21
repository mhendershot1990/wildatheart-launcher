import type { SessionInfo } from "../../../shared/bridge";
import type {
  Camera,
  Health,
  Project,
  ProjectDetail,
  ProjectField,
  ProjectFolderPreview,
  ProjectFolderPreviewRequest,
  ShootDay,
} from "@/api/types";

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

export const health: Health = {
  status: "ok",
  version: "0.1.0",
  schema_revision: "0003",
  db_ok: true,
  last_backup_at: T,
  last_backup_ok: true,
  min_client_version: "0.1.0",
};

function project(
  uuid: string,
  code: string,
  name: string,
  client: string | null,
  extra: Partial<Project> = {},
): Project {
  return {
    uuid,
    code,
    name,
    client,
    status: "active",
    storage_root_key: "nas",
    root_path: `Projects/${code}`,
    default_fps: "24000/1001",
    required_copies: 2,
    destination_template: "Footage/D{day:02}/{camera}/{roll}",
    fields: {},
    has_files: false,
    archived_at: null,
    created_at: T,
    updated_at: T,
    version: 1,
    ...extra,
  };
}

export const projects: Project[] = [
  project("p-001", "WAH-2026-014", "Northern Lights", "Atlas Films"),
  project("p-002", "WAH-2026-011", "Salt & Iron", "Harbour Pictures", { default_fps: "25" }),
  project("p-003", "WAH-2025-087", "The Long Quiet", null, { status: "archived", archived_at: T }),
];

export const projectDetail = (uuid: string): ProjectDetail => ({
  ...(projects.find((p) => p.uuid === uuid) ?? projects[0]),
  rolls_total: 6,
  rolls_by_status: { secured: 3, has_issues: 1, offloading: 1, registered: 1 },
});

const day = (n: number): ShootDay => ({
  uuid: `d-${n}`,
  project_uuid: "p-001",
  day_number: n,
  date: `2026-12-0${n}`,
  unit: "main",
  label: n === 2 ? "INTERVIEW" : null,
  notes: null,
  version: 1,
});

export const shootDays: ShootDay[] = [day(1), day(2), day(3)];

const camera = (label: string, make: string, model: string): Camera => ({
  uuid: `c-${label.toLowerCase()}`,
  project_uuid: "p-001",
  label,
  make,
  model,
  serial: null,
  version: 1,
});

export const cameras: Camera[] = [
  camera("A", "RED", "V-RAPTOR [X]"),
  camera("B", "Sony", "BURANO"),
  camera("C", "Blackmagic", "PYXIS 6K"),
];

const option = (value: string, n: number, group: string, label = value) => ({
  uuid: `o-${value}`,
  value,
  label,
  sort_order: n,
  attributes: { category: group },
  group,
  archived_at: null,
  version: 1,
});

const group = (code: string, label: string, n: number) => ({
  uuid: `g-${code}`,
  code,
  label,
  sort_order: n,
  archived_at: null,
  version: 1,
});

const noGroups = { group_key: null, group_label: null, groups: [] };

/** GET /project-fields: the example playbook's three fields. */
export const projectFields: ProjectField[] = [
  {
    uuid: "f-program",
    key: "program",
    label: "Program",
    field_type: "choice",
    required: true,
    pattern: null,
    sort_order: 1,
    archived_at: null,
    version: 1,
    group_key: "category",
    group_label: "Program category",
    groups: [group("01_EVENTS", "Events", 1), group("02_PODCASTS", "Podcasts", 2)],
    options: [
      option("WAHR", 1, "01_EVENTS", "Wild at Heart Retreat"),
      option("CAP", 2, "02_PODCASTS"),
    ],
  },
  {
    uuid: "f-date",
    key: "publish_date",
    label: "Publish date",
    field_type: "date",
    required: true,
    pattern: null,
    sort_order: 2,
    archived_at: null,
    version: 1,
    ...noGroups,
    options: [],
  },
  {
    uuid: "f-title",
    key: "short_title",
    label: "Short title",
    field_type: "text",
    required: true,
    pattern: "[A-Za-z0-9]+(-[A-Za-z0-9]+)*",
    sort_order: 3,
    archived_at: null,
    version: 1,
    ...noGroups,
    options: [],
  },
];

/** POST /projects/folder-preview, the playbook's template filled from the request; the code
 *  template is `{program}-{year}-{seq:03}` with no projects yet. */
export function folderPreviewFor(body: ProjectFolderPreviewRequest): ProjectFolderPreview {
  const f = body.fields;
  const missing = ["program", "publish_date", "short_title"].filter((k) => f[k] === undefined);
  const category = f.program === "CAP" ? "02_PODCASTS" : "01_EVENTS";
  const date = String(f.publish_date ?? "");
  const path = `${category}/${f.program}/${date.slice(0, 4)}/${date}_${f.program}_${f.short_title}`;
  return {
    storage_root: "primary",
    storage_root_label: "Production NAS",
    root_path: missing.length ? null : path,
    missing,
    problem: null,
    taken: false,
    suggested_code: f.program === undefined ? null : `${f.program}-2026-001`,
  };
}
