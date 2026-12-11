import { create, get, patch, post } from "./client";
import type {
  Camera,
  Clip,
  Health,
  Me,
  Offload,
  OffloadIssue,
  Page,
  PlanPage,
  Project,
  ProjectCreate,
  ProjectDetail,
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
  list: (status?: string) => get<Page<Project>>("/projects", { status, limit: 500 }),
  archive: (uuid: string) => post<Project>(`/projects/${uuid}/archive`),
  get: (uuid: string) => get<ProjectDetail>(`/projects/${uuid}`),
  create: (body: ProjectCreate) => create<Project>("/projects", body),
  update: (uuid: string, body: Partial<ProjectCreate>, version: number) =>
    patch<Project>(`/projects/${uuid}`, body, version),
  shootDays: (uuid: string) => get<Page<ShootDay>>(`/projects/${uuid}/shoot-days`, { limit: 500 }),
  cameras: (uuid: string) => get<Page<Camera>>(`/projects/${uuid}/cameras`, { limit: 500 }),
  createShootDay: (uuid: string, body: { day_number: number; date?: string | null }) =>
    create<ShootDay>(`/projects/${uuid}/shoot-days`, body),
  createCamera: (uuid: string, body: { label: string }) =>
    create<Camera>(`/projects/${uuid}/cameras`, body),
  rolls: (uuid: string) => get<Page<Roll>>(`/projects/${uuid}/rolls`, { limit: 500 }),
  clips: (uuid: string, filters: Record<string, string | undefined> = {}) =>
    get<Page<Clip>>(`/projects/${uuid}/clips`, { ...filters, limit: 500 }),
};

// Registration, retry and the copy itself go through the copy engine (window.launcher.copyd),
// which calls POST /offloads, the manifest, plan and retry endpoints from the main process.
export const offloads = {
  list: (project: string) => get<Page<Offload>>("/offloads", { project, limit: 100 }),
  get: (uuid: string) => get<Offload>(`/offloads/${uuid}`),
  /** One page of a committed offload's plan (2000 lines a page). */
  plan: (uuid: string, page: number) => get<PlanPage>(`/offloads/${uuid}/plan`, { page }),
  /** Server-only cancel, for an offload with no local copy job (e.g. a discarded preview). */
  cancel: (uuid: string) => post<Offload>(`/offloads/${uuid}/cancel`),
};

export const issues = {
  forOffload: (offload: string) =>
    get<Page<OffloadIssue>>("/issues", { offload, open: true, limit: 200 }),
  acknowledge: (uuid: string) => post(`/issues/${uuid}/acknowledge`),
  accept: (uuid: string, note: string) => post(`/issues/${uuid}/accept`, { note }),
};

export const proxies = {
  presets: () => get<Page<ProxyPreset>>("/proxy-presets"),
  jobs: (project: string) => get<Page<ProxyJob>>("/proxy-jobs", { project, limit: 100 }),
  createJob: (body: ProxyJobCreate) => create<ProxyJob>("/proxy-jobs", body),
  cancelJob: (uuid: string) => post<ProxyJob>(`/proxy-jobs/${uuid}/cancel`),
  renderNodes: () => get<Page<RenderNode>>("/render-nodes"),
};
