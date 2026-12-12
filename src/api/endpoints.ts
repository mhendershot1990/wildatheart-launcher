import { create, get, patch, post } from "./client";
import { PAGE_LIMIT } from "./paging";
import type {
  Camera,
  Clip,
  Health,
  Me,
  Offload,
  OffloadIssue,
  Page,
  PlanPage,
  PlanPreview,
  PlanPreviewRequest,
  Project,
  ProjectCreate,
  ProjectDetail,
  ProjectUpdate,
  ProxyJob,
  ProxyJobCreate,
  ProxyPreset,
  RenderNode,
  Roll,
  SessionUser,
  ShootDay,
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

export const projects = {
  list: (status?: string, cursor?: string) =>
    get<Page<Project>>("/projects", { status, limit: PAGE_LIMIT, cursor }),
  archive: (uuid: string) => post<Project>(`/projects/${uuid}/archive`),
  get: (uuid: string) => get<ProjectDetail>(`/projects/${uuid}`),
  create: (body: ProjectCreate) => create<Project>("/projects", body),
  update: (uuid: string, body: ProjectUpdate, version: number) =>
    patch<Project>(`/projects/${uuid}`, body, version),
  shootDays: (uuid: string, cursor?: string) =>
    get<Page<ShootDay>>(`/projects/${uuid}/shoot-days`, { limit: PAGE_LIMIT, cursor }),
  cameras: (uuid: string, cursor?: string) =>
    get<Page<Camera>>(`/projects/${uuid}/cameras`, { limit: PAGE_LIMIT, cursor }),
  createShootDay: (uuid: string, body: { day_number: number; date?: string | null }) =>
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

export const proxies = {
  presets: (cursor?: string) =>
    get<Page<ProxyPreset>>("/proxy-presets", { limit: PAGE_LIMIT, cursor }),
  jobs: (project: string) => get<Page<ProxyJob>>("/proxy-jobs", { project, limit: 100 }),
  createJob: (body: ProxyJobCreate) => create<ProxyJob>("/proxy-jobs", body),
  cancelJob: (uuid: string) => post<ProxyJob>(`/proxy-jobs/${uuid}/cancel`),
  renderNodes: (cursor?: string) =>
    get<Page<RenderNode>>("/render-nodes", { limit: PAGE_LIMIT, cursor }),
};
