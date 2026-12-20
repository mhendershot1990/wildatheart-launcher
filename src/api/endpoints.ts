import { create, get, patch, post } from "./client";
import { PAGE_LIMIT } from "./paging";
import type {
  JobRecipe,
  RenderPreset,
  ResolveJob,
  ResolveJobDetail,
  ResolveJobSend,
  ResolveProject,
  Workstation,
} from "./resolveTypes";
import type {
  Camera,
  ClipDetail,
  Clip,
  Health,
  Me,
  Offload,
  OffloadIssue,
  Page,
  PathProfile,
  PlanPage,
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
  WorkstationMount,
} from "./types";

// One function per endpoint in dev-docs/04-api.md that the launcher uses. Paths are under /api/v1.

export const system = {
  health: () => get<Health>("/health"),
  me: () => get<Me>("/me"),
  /** This workstation's storage mounts (needs X-WAH-Workstation). */
  mounts: () => get<WorkstationMount[]>("/workstation/mounts"),
  changePassword: (current_password: string, new_password: string) =>
    post<SessionUser>("/auth/change-password", { current_password, new_password }),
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
    post<PlanPreview>(`/projects/${uuid}/copy-rules/preview`, body),
  /** The project's effective, non-archived path profiles the launcher may use. */
  launcherProfiles: (uuid: string) =>
    get<PathProfile[]>(`/projects/${uuid}/path-profiles`, { app: "launcher" }),
  resolveProjects: (uuid: string) => get<ResolveProject[]>(`/projects/${uuid}/resolve-projects`),
};

export const clips = {
  /** With files and rendered proxies (paths for this workstation). */
  get: (uuid: string) => get<ClipDetail>(`/clips/${uuid}`),
};

// Registration, retry and the copy itself go through the copy engine (window.launcher.copyd),
// which calls POST /offloads, the manifest, plan and retry endpoints from the main process.
export const offloads = {
  list: (project: string, cursor?: string) =>
    get<Page<Offload>>("/offloads", { project, limit: PAGE_LIMIT, cursor }),
  get: (uuid: string) => get<Offload>(`/offloads/${uuid}`),
  /** One page of a committed offload's plan (2000 lines a page). */
  plan: (uuid: string, page: number) => get<PlanPage>(`/offloads/${uuid}/plan`, { page }),
  /** Server-only cancel, for an offload with no local copy job (e.g. a discarded preview). */
  cancel: (uuid: string) => post<Offload>(`/offloads/${uuid}/cancel`),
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
  recipes: () => get<JobRecipe[]>("/job-recipes"),
  /** Newest first. `workstation`: jobs targeted at or claimed by it. */
  jobs: (filter: { project?: string; workstation?: string }, limit = 100) =>
    get<Page<ResolveJob>>("/resolve-jobs", { ...filter, limit }),
  job: (uuid: string) => get<ResolveJobDetail>(`/resolve-jobs/${uuid}`),
  /** One job per shoot day the clips belong to. */
  send: (body: ResolveJobSend) => create<{ jobs: ResolveJob[] }>("/resolve-jobs", body),
  cancel: (uuid: string) => post<ResolveJob>(`/resolve-jobs/${uuid}/cancel`),
};

export const admin = {
  /** Admins only (403 otherwise): the only place the server says which machines are render nodes. */
  workstations: () => get<Workstation[]>("/admin/workstations"),
};
