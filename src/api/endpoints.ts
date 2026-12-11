import { create, get, patch, post } from "./client";
import type {
  Camera,
  Clip,
  Health,
  Me,
  OffloadDetail,
  OffloadRegister,
  OffloadRegistered,
  OffloadSummary,
  Page,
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
} from "./types";

// One function per endpoint in dev-docs/04-api.md that the launcher uses. Paths are under /api/v1.

export const system = {
  health: () => get<Health>("/health"),
  me: () => get<Me>("/me"),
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
  rolls: (uuid: string) => get<Page<Roll>>(`/projects/${uuid}/rolls`, { limit: 500 }),
  clips: (uuid: string, filters: Record<string, string | undefined> = {}) =>
    get<Page<Clip>>(`/projects/${uuid}/clips`, { ...filters, limit: 500 }),
};

export const offloads = {
  list: (project: string) => get<Page<OffloadSummary>>("/offloads", { project, limit: 100 }),
  get: (uuid: string) => get<OffloadDetail>(`/offloads/${uuid}`),
  register: (body: OffloadRegister) => create<OffloadRegistered>("/offloads", body),
  cancel: (uuid: string) => post<OffloadDetail>(`/offloads/${uuid}/cancel`),
  retry: (uuid: string, destination_label: string) =>
    create<OffloadDetail>(`/offloads/${uuid}/retry`, { destination_label }),
};

export const issues = {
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
