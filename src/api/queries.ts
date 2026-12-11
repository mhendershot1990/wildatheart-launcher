import { useQuery } from "@tanstack/react-query";
import { bridge } from "./client";
import * as api from "./endpoints";
import { keys } from "./keys";

const items = <T>(page: { items: T[] }) => page.items;

export const useHealth = () =>
  useQuery({ queryKey: keys.health, queryFn: api.system.health, refetchInterval: 30_000 });

export const useProjects = () =>
  useQuery({ queryKey: keys.projects, queryFn: () => api.projects.list().then(items) });

export const useProject = (uuid: string) =>
  useQuery({ queryKey: keys.project(uuid), queryFn: () => api.projects.get(uuid) });

export const useShootDays = (uuid: string) =>
  useQuery({
    queryKey: keys.shootDays(uuid),
    queryFn: () => api.projects.shootDays(uuid).then(items),
  });

export const useCameras = (uuid: string) =>
  useQuery({ queryKey: keys.cameras(uuid), queryFn: () => api.projects.cameras(uuid).then(items) });

export const useRolls = (uuid: string) =>
  useQuery({ queryKey: keys.rolls(uuid), queryFn: () => api.projects.rolls(uuid).then(items) });

export const useClips = (uuid: string) =>
  useQuery({ queryKey: keys.clips(uuid), queryFn: () => api.projects.clips(uuid).then(items) });

export const useOffloads = (project: string) =>
  useQuery({
    queryKey: keys.offloads(project),
    queryFn: () => api.offloads.list(project).then(items),
  });

export const useOffload = (uuid: string) =>
  useQuery({ queryKey: keys.offload(uuid), queryFn: () => api.offloads.get(uuid) });

/** Every line of a committed offload's plan (all pages; the first page says how many). */
export const useOffloadPlan = (uuid: string) =>
  useQuery({
    queryKey: keys.plan(uuid),
    queryFn: async () => {
      const first = await api.offloads.plan(uuid, 1);
      const rest = await Promise.all(
        Array.from({ length: first.pages - 1 }, (_, i) => api.offloads.plan(uuid, i + 2)),
      );
      return [first, ...rest].flatMap((p) => p.lines);
    },
    staleTime: Infinity,
  });

export const useOffloadIssues = (uuid: string) =>
  useQuery({
    queryKey: keys.issues(uuid),
    queryFn: () => api.issues.forOffload(uuid).then(items),
  });

/** Empty when this workstation has no id set (the server needs X-WAH-Workstation). */
export const useWorkstationMounts = () =>
  useQuery({ queryKey: keys.mounts, queryFn: api.system.mounts, retry: false });

export const usePresets = () =>
  useQuery({ queryKey: keys.presets, queryFn: () => api.proxies.presets().then(items) });

export const useProxyJobs = (project: string) =>
  useQuery({
    queryKey: keys.proxyJobs(project),
    queryFn: () => api.proxies.jobs(project).then(items),
  });

export const useRenderNodes = () =>
  useQuery({ queryKey: keys.renderNodes, queryFn: () => api.proxies.renderNodes().then(items) });

/** Local to this workstation (main process reads /Volumes); not a server call. */
export const useVolumes = () =>
  useQuery({
    queryKey: keys.volumes,
    queryFn: () => bridge().volumes.list(),
    refetchInterval: 5_000,
  });

export const useSettings = () =>
  useQuery({ queryKey: keys.settings, queryFn: () => bridge().settings.get() });
