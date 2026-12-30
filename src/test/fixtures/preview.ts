import { effectiveTag, placeOf } from "@/screens/offload/tagging";
import type {
  AssetType,
  FileTag,
  MissingVariable,
  PathTemplate,
  PlanFolder,
  PlanPreview,
  PlanPreviewRequest,
  StorageRoot,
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

const root = (key: string, label: string): StorageRoot => ({
  uuid: `sr-${key}`,
  key,
  label,
  description: null,
  archived_at: null,
  version: 1,
});

/** This workstation mounts only the NAS. */
export const storageRoots = [root("nas", "NAS"), root("cloud", "Cloud")];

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
  { ...path("stock", "Stock", "Stock"), storage_root_key: "cloud", folder: "Stock" },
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
    destinations: ["Locations"],
    verify_mode: "verified",
    extra_checksums: ["md5"],
  }),
  workflow("wf-backup", "Backup drive", { destinations: ["SHUTTLE_07"] }),
  workflow("wf-full", "Card to proxies", {
    kind: "full",
    destinations: ["Locations"],
    steps: [{ type: "tag" }, { type: "copy" }, { type: "import" }, { type: "render" }],
  }),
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
  workflows: Array<string | null>;
  templates: string[];
  clash: boolean;
}

function plan(file: ManifestFile, req: PlanPreviewRequest): Planned {
  const tag = effectiveTag(req.tags, file.path);
  if (!tag.asset_type && file.clip) tag.asset_type = "ocf";
  const excluded = req.exclude.some((e) => under(file.path, e));
  const row = placeOf(req.copy_rows, tag.asset_type ?? "");
  const all = req.jobs.flatMap((job) => job.workflow ?? []);
  const takers = tag.asset_type === "ocf" ? all : [];
  const picked = tag.workflows ?? takers.slice(0, 1);
  const byHand = tag.path_templates ?? row?.path_templates ?? [];
  const templates = byHand.length === 0 && picked.length > 0 ? ["originals"] : byHand;
  const placed = tag.asset_type && templates.length > 0 ? "planned" : "waiting";
  return {
    file,
    state: excluded ? "not_planned" : row?.in_place ? "in_place" : placed,
    tag,
    workflows: picked.length > 0 ? picked : [null],
    templates,
    clash: !excluded && takers.length > 1 && !tag.workflows,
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

const FOLDERS: Record<string, string> = { originals: "Footage/A/A003", stock: "Stock" };

const locationOf = (template: string) => (template === "stock" ? "Cloud" : "NAS");

function foldersOf(files: Planned[], missing: boolean): PlanFolder[] {
  const folders = new Map<string, PlanFolder>();
  const places = files.flatMap((f) =>
    f.workflows.flatMap((workflow) =>
      (f.state === "planned" ? f.templates : [null]).map((template) => ({ f, workflow, template })),
    ),
  );
  for (const { f, workflow, template } of places) {
    const key = [f.state, f.tag.asset_type, template, workflow].join("|");
    const folder = folders.get(key) ?? {
      action: ACTIONS[f.state] as PlanFolder["action"],
      asset_type: f.tag.asset_type ?? null,
      path_template: template,
      workflow,
      source: null,
      location: template && locationOf(template),
      on_drive: false,
      target_folder:
        !template || (missing && template === "originals") ? null : (FOLDERS[template] ?? "Docs"),
      file_count: 0,
      bytes: 0,
    };
    folder.file_count += 1;
    folder.bytes += f.file.size;
    folders.set(key, folder);
  }
  return [...folders.values()];
}

/** Each file on its own, where the server would name whole folders. */
function filesOf(files: Planned[]): PlanPreview["files"] {
  const groups = new Map<string, PlanPreview["files"][number]>();
  for (const f of files) {
    const path_templates = f.state === "planned" ? f.templates : [];
    const asset_type = f.tag.asset_type ?? null;
    const action = ACTIONS[f.state] as PlanFolder["action"];
    const key = [action, asset_type, ...path_templates].join("|");
    const group = groups.get(key) ?? {
      action,
      asset_type,
      path_templates,
      file_count: 0,
      paths: [],
    };
    group.file_count += 1;
    group.paths.push(f.file.path);
    groups.set(key, group);
  }
  return [...groups.values()];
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
  const missing = planned.some((f) => f.templates.includes("originals")) && !req.camera_uuid;
  const clashes = files.filter((f) => f.clash).map((f) => f.file.path);
  const inJob = (uuid: string | null) => planned.filter((f) => f.workflows.includes(uuid));
  const count = (state: PlanState) => files.filter((f) => f.state === state).length;
  const workflows = req.jobs.flatMap((job) => job.workflow ?? []);
  const jobs = [...workflows, ...(inJob(null).length > 0 ? [null] : [])].map((uuid) => ({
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
    files: filesOf(files),
    untagged: [],
    waiting: waitingOf(files),
    clashes: clashes.length > 0 ? [{ workflows, paths: clashes }] : [],
    unplaced: [],
    missing_variables: missing ? [CAMERA] : [],
    conflicts: [],
    unmounted: planned.some((f) => f.templates.includes("stock")) ? ["Cloud"] : [],
    ready: !missing && clashes.length === 0,
  };
}
