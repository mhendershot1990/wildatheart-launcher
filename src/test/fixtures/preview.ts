import { effectiveTag, placeOf } from "@/screens/offload/tagging";
import type {
  AssetType,
  FileTag,
  MissingVariable,
  PathTemplate,
  PlanFolder,
  PlanPreview,
  PlanPreviewRequest,
  Workflow,
} from "@/api/types";
import type { ManifestFile, PlanState } from "../../../shared/copyd";

// The scanned card behind the wizard tests, the studio's setup, and a fake of
// POST /projects/{uuid}/copy-plan/preview: camera files are tagged by themselves, documents
// aren't, and the originals path needs a camera.

const clip = (i: number) => `A003_C00${i}_1201XQ`;

export const manifestFiles: ManifestFile[] = [
  ...[1, 2, 3, 4].flatMap((i) =>
    ["R3D", "RMD"].map((ext): ManifestFile => ({
      path: `A003/${clip(i)}.RDC/${clip(i)}_001.${ext}`,
      size: 100,
      kind: ext === "R3D" ? "video" : "sidecar",
      clip: clip(i),
    })),
  ),
  { path: "Docs/notes.pdf", size: 4, kind: "other" },
  { path: "Docs/scan.pdf", size: 96, kind: "other" },
];

const type = (key: string, label: string): AssetType => ({
  uuid: `at-${key}`,
  key,
  label,
  description: null,
  is_system: false,
  archived_at: null,
  version: 1,
});

export const assetTypes = [
  type("ocf", "Original camera files"),
  type("document", "Documents"),
  type("audio", "Original audio"),
  type("proxy", "Proxy"),
];

const path = (key: string, label: string, folder: string, kind: PathTemplate["type"] = "copy") => ({
  uuid: `pt-${key}`,
  project_uuid: null,
  key,
  label,
  type: kind,
  storage_root_key: "nas",
  folder: `{project_path}/${folder}`,
  file_name: null,
  create_on_project_start: false,
  archived_at: null,
  version: 1,
});

export const pathTemplates: PathTemplate[] = [
  path("originals", "Originals", "Footage/{camera}/{roll}"),
  path("documents", "Documents", "Docs"),
  path("proxies", "Proxies", "Proxies/{roll}", "render"),
];

const workflow = (uuid: string, label: string, over: Partial<Workflow> = {}): Workflow => ({
  uuid,
  project_uuid: null,
  key: uuid,
  kind: "ingest",
  label,
  filter: { asset_type: "ocf" },
  steps: [{ type: "copy" }],
  destinations: [],
  verify_mode: "verified_with_source",
  extra_checksums: [],
  archived_at: null,
  version: 1,
  ...over,
});

/** Both ingest workflows take the camera files. */
export const workflows: Workflow[] = [
  workflow("wf-card", "Camera card", {
    destinations: ["NAS"],
    verify_mode: "verified",
    extra_checksums: ["md5"],
  }),
  workflow("wf-backup", "Backup drive", { destinations: ["SHUTTLE_07"] }),
  workflow("wf-proxies", "Proxies", {
    kind: "resolve",
    steps: [{ type: "open_project" }, { type: "import" }, { type: "render" }],
  }),
  workflow("wf-day", "Shoot day", {
    kind: "resolve",
    steps: [{ type: "open_project" }, { type: "import" }, { type: "sync_audio" }],
  }),
];

const under = (path: string, folder: string) => path === folder || path.startsWith(`${folder}/`);

interface Planned {
  file: ManifestFile;
  state: PlanState;
  tag: FileTag;
  workflow: string | null;
  template?: string;
  clash: boolean;
}

function plan(file: ManifestFile, req: PlanPreviewRequest): Planned {
  const tag = effectiveTag(req.tags, file.path);
  if (!tag.asset_type && file.clip) tag.asset_type = "ocf";
  const excluded = req.exclude.some((e) => under(file.path, e));
  const row = placeOf(req.copy_rows, tag.asset_type ?? "");
  const takers = tag.asset_type === "ocf" ? req.workflows : [];
  const picked = tag.workflow ?? takers[0] ?? null;
  const byHand = tag.path_template ?? row?.path_template ?? undefined;
  const template = byHand ?? (picked ? "originals" : undefined);
  const placed = tag.asset_type && template ? "planned" : "waiting";
  return {
    file,
    state: excluded ? "not_planned" : row?.in_place ? "in_place" : placed,
    tag,
    workflow: picked,
    template,
    clash: !excluded && takers.length > 1 && !tag.workflow,
  };
}

const ACTIONS = { planned: "copy", not_planned: "skip", in_place: "in_place", waiting: "wait" };

const CAMERA: MissingVariable = {
  name: "camera",
  label: "Camera",
  source: "camera",
  path_templates: ["originals"],
  paths: [],
  field: null,
  options: [
    { value: "c-a", label: "A" },
    { value: "c-b", label: "B" },
  ],
};

function foldersOf(files: Planned[], missing: boolean): PlanFolder[] {
  const folders = new Map<string, PlanFolder>();
  for (const f of files) {
    const target = f.template === "originals" ? "Footage/A/A003" : "Docs";
    const key = [f.state, f.tag.asset_type, f.template, f.workflow].join("|");
    const folder = folders.get(key) ?? {
      action: ACTIONS[f.state] as PlanFolder["action"],
      asset_type: f.tag.asset_type ?? null,
      path_template: f.template ?? null,
      workflow: f.workflow,
      source: null,
      target_folder:
        f.state !== "planned" || (missing && f.template === "originals") ? null : target,
      file_count: 0,
      bytes: 0,
    };
    folder.file_count += 1;
    folder.bytes += f.file.size;
    folders.set(key, folder);
  }
  return [...folders.values()];
}

function waitingOf(files: Planned[]): PlanPreview["waiting"] {
  const waiting = files.filter((f) => f.state === "waiting");
  const types = [...new Set(waiting.map((f) => f.tag.asset_type ?? null))];
  return types.map((asset_type) => ({
    asset_type,
    paths: waiting.filter((f) => (f.tag.asset_type ?? null) === asset_type).map((f) => f.file.path),
  }));
}

export function previewFor(req: PlanPreviewRequest): PlanPreview {
  // Offload o-5 has only its documents left to copy.
  const left = manifestFiles.filter((f) => req.offload !== "o-5" || under(f.path, "Docs"));
  const files = left.map((file) => plan(file, req));
  const planned = files.filter((f) => f.state === "planned");
  const missing = planned.some((f) => f.template === "originals") && !req.camera_uuid;
  const clashes = files.filter((f) => f.clash).map((f) => f.file.path);
  const inJob = (uuid: string | null) => planned.filter((f) => f.workflow === uuid);
  const count = (state: PlanState) => files.filter((f) => f.state === state).length;
  const jobs = [...req.workflows, ...(inJob(null).length > 0 ? [null] : [])].map((uuid) => ({
    workflow: uuid,
    file_count: inJob(uuid).length,
    bytes: 0,
  }));
  return {
    roll_name: req.roll_name ?? null,
    card_format: "red",
    clip_count: 4,
    file_count: files.length,
    bytes: files.reduce((n, f) => n + f.file.size, 0),
    files_by_plan_state: {
      planned: count("planned"),
      not_planned: count("not_planned"),
      in_place: count("in_place"),
      waiting: count("waiting"),
    },
    jobs,
    folders: foldersOf(files, missing),
    tags: [],
    untagged: [],
    waiting: waitingOf(files),
    clashes: clashes.length > 0 ? [{ workflows: req.workflows, paths: clashes }] : [],
    unplaced: [],
    missing_variables: missing ? [CAMERA] : [],
    conflicts: [],
    ready: !missing && clashes.length === 0,
  };
}
