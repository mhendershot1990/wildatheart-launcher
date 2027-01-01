import { create, get, patch, post, put, remove, request } from "./client";
import type { CopyChoices, PathPreview, PathSave } from "./copyChoices";
import { PAGE_LIMIT } from "./paging";
import type {
  RenderPreset,
  ResolveJob,
  ResolveJobDetail,
  ResolveJobSend,
  ResolveProject,
  WaitingPart,
  Workstation,
  WorkstationUpdate,
} from "./resolveTypes";
import type {
  AssetType,
  Camera,
  ClipDetail,
  Clip,
  CopyJob,
  CopyPlanLine,
  Health,
  Me,
  Offload,
  OffloadIssue,
  Page,
  PathTemplate,
  PlanPreview,
  PlanPreviewRequest,
  Project,
  ProjectCreate,
  ProjectField,
  ProjectFolderPreview,
  ProjectFolderPreviewRequest,
  ProjectDetail,
  ProjectUpdate,
  Roll,
  SessionUser,
  ShootDay,
  ShootDayCreate,
  StorageRoot,
  Workflow,
  WorkstationMount,
} from "./types";

// One function per endpoint in dev-docs/04-api.md that the launcher uses. Paths are under /api/v1.

export const system = {
  health: () => get<Health>("/health"),
  me: () => get<Me>("/me"),
  changePassword: (current_password: string, new_password: string) =>
    post<SessionUser>("/auth/change-password", { current_password, new_password }),
};

/** This Mac on the server (needs X-WAH-Workstation); it adds itself through the bridge. */
export const thisMac = {
  get: () => get<Workstation>("/workstation"),
  update: (body: WorkstationUpdate) => patch<Workstation>("/workstation", body),
  setFolder: (location: string, mount_path: string) =>
    put<WorkstationMount>(`/workstation/mounts/${location}`, { mount_path }),
  clearFolder: (location: string) => remove(`/workstation/mounts/${location}`),
};

/** Admin-defined project fields (Program, Publish date …); archived ones left out. */
export const projectFields = {
  list: () => get<ProjectField[]>("/project-fields"),
};

export const projects = {
  list: (status?: string, cursor?: string) =>
    get<Page<Project>>("/projects", { status, limit: PAGE_LIMIT, cursor }),
  archive: (uuid: string) => post<Project>(`/projects/${uuid}/archive`),
  get: (uuid: string) => get<ProjectDetail>(`/projects/${uuid}`),
  create: (body: ProjectCreate) => create<Project>("/projects", body),
  /** Where New project would put the folder with these values. Creates nothing. */
  folderPreview: (body: ProjectFolderPreviewRequest) =>
    post<ProjectFolderPreview>("/projects/folder-preview", body),
  update: (uuid: string, body: ProjectUpdate, version: number) =>
    patch<Project>(`/projects/${uuid}`, body, version),
  shootDays: (uuid: string, cursor?: string) =>
    get<Page<ShootDay>>(`/projects/${uuid}/shoot-days`, { limit: PAGE_LIMIT, cursor }),
  cameras: (uuid: string, cursor?: string) =>
    get<Page<Camera>>(`/projects/${uuid}/cameras`, { limit: PAGE_LIMIT, cursor }),
  createShootDay: (uuid: string, body: ShootDayCreate) =>
    create<ShootDay>(`/projects/${uuid}/shoot-days`, body),
  createCamera: (uuid: string, body: { label: string }) =>
    create<Camera>(`/projects/${uuid}/cameras`, body),
  rolls: (uuid: string, cursor?: string) =>
    get<Page<Roll>>(`/projects/${uuid}/rolls`, { limit: PAGE_LIMIT, cursor }),
  clips: (uuid: string, cursor?: string) =>
    get<Page<Clip>>(`/projects/${uuid}/clips`, { limit: PAGE_LIMIT, cursor }),
  /** The copy plan a manifest would get with these values, and what it still needs. Read-only. */
  previewPlan: (uuid: string, body: PlanPreviewRequest) =>
    post<PlanPreview>(`/projects/${uuid}/copy-plan/preview`, body),
  /** The paths this project can use: its own first, then the studio's. */
  pathTemplates: (uuid: string, type: PathTemplate["type"]) =>
    get<PathTemplate[]>(`/projects/${uuid}/path-templates`, { type }),
  workflows: (uuid: string) => get<Workflow[]>(`/projects/${uuid}/workflows`),
  resolveProjects: (uuid: string) => get<ResolveProject[]>(`/projects/${uuid}/resolve-projects`),
};

/** The studio's setup, made in the server's admin pages. */
export const pipeline = {
  storageRoots: () => get<StorageRoot[]>("/storage-roots"),
  assetTypes: () => get<AssetType[]>("/asset-types"),
};

export const clips = {
  /** With files and rendered proxies (paths for this workstation). */
  get: (uuid: string) => get<ClipDetail>(`/clips/${uuid}`),
};

// Registration, retry and the copy itself go through the copy engine (window.launcher.copyd),
// which calls POST /offloads and the manifest, copy-job, plan and retry endpoints from the main
// process.
export const offloads = {
  list: (project: string, cursor?: string) =>
    get<Page<Offload>>("/offloads", { project, limit: PAGE_LIMIT, cursor }),
  get: (uuid: string) => get<Offload>(`/offloads/${uuid}`),
  /** Server-only cancel, for an offload with no copy running on this workstation. */
  cancel: (uuid: string) => post<Offload>(`/offloads/${uuid}/cancel`),
  /** Where the first 2,000 files of a copy job go. */
  jobPlan: (copyJob: string) =>
    get<{ lines: CopyPlanLine[] }>(`/copy-jobs/${copyJob}/plan`, { page: 1 }),
  cancelJob: (copyJob: string) => post<CopyJob>(`/copy-jobs/${copyJob}/cancel`),
  /** A Full workflow's Resolve part: send it again after a refusal, or drop it. */
  resolvePart: (copyJob: string, send: boolean) =>
    post<CopyJob>(`/copy-jobs/${copyJob}/resolve`, { send }),
};

export const issues = {
  forOffload: (offload: string, cursor?: string) =>
    get<Page<OffloadIssue>>("/issues", { offload, open: true, limit: PAGE_LIMIT, cursor }),
  acknowledge: (uuid: string) => post(`/issues/${uuid}/acknowledge`),
  accept: (uuid: string, note: string) => post(`/issues/${uuid}/accept`, { note }),
};

// Resolve jobs (dev-docs/10, 04 §Resolve jobs). Jobs are sent here and claimed by a Resolve
// worker (headless wah-resolve-worker on a render node, later the Resolve plugin).
export const resolve = {
  presets: () => get<RenderPreset[]>("/render-presets"),
  /** Newest first. `workstation`: jobs targeted at or claimed by it. */
  jobs: (filter: { project?: string; workstation?: string }, limit = 100) =>
    get<Page<ResolveJob>>("/resolve-jobs", { ...filter, limit }),
  job: (uuid: string) => get<ResolveJobDetail>(`/resolve-jobs/${uuid}`),
  /** One job per shoot day the clips belong to. */
  send: (body: ResolveJobSend) => create<{ jobs: ResolveJob[] }>("/resolve-jobs", body),
  cancel: (uuid: string) => post<ResolveJob>(`/resolve-jobs/${uuid}/cancel`),
  /** Unfinished jobs of every project, in the order they run. */
  queue: () => get<ResolveJob[]>("/resolve-jobs/queue"),
  /** Full workflows whose copy isn't verified yet. */
  waiting: () => get<WaitingPart[]>("/resolve-jobs/waiting"),
  /** Puts a queued job in front of another one; null: at the end. */
  move: (uuid: string, before: string | null) =>
    post<ResolveJob>(`/resolve-jobs/${uuid}/move`, { before }),
};

export const admin = {
  /** Admins only (403 otherwise): the only place the server says which machines are render nodes. */
  workstations: () => get<Workstation[]>("/admin/workstations"),
};

export const copyChoices = (home?: string) =>
  request<CopyChoices>({ method: "GET", api: "v2", path: "/copy-choices", query: { home } });

/** Paths people make for a type of thing in a program or project (dev-docs/17 Path presets). */
export const paths = {
  preview: (body: PathPreview) =>
    request<{ folder: string; shared: boolean }>({
      method: "POST",
      api: "v2",
      path: "/path-preview",
      body,
    }),
  save: (holder: string, body: PathSave) =>
    request<null>({ method: "PUT", api: "v2", path: `/assets/${holder}/paths`, body }),
  remove: (holder: string, type: string, name: string) =>
    request<null>({
      method: "DELETE",
      api: "v2",
      path: `/assets/${holder}/paths`,
      query: { type, name },
    }),
};
