import { skipToken, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { bridge } from "./client";
import * as api from "./endpoints";
import { keys } from "./keys";
import { fetchAll, type PageFetcher } from "./paging";
import type { Clip } from "./types";

// List queries follow `next_cursor` through every page (src/api/paging.ts), so screens and their
// filters always see the whole list, not just the first page.

export const useHealth = () =>
  useQuery({ queryKey: keys.health, queryFn: api.system.health, refetchInterval: 30_000 });

export const useProjects = () =>
  useQuery({
    queryKey: keys.projects,
    queryFn: () => fetchAll((c) => api.projects.list(undefined, c)),
  });

export const useProject = (uuid: string) =>
  useQuery({ queryKey: keys.project(uuid), queryFn: () => api.projects.get(uuid) });

export const useShootDays = (uuid: string) =>
  useQuery({
    queryKey: keys.shootDays(uuid),
    queryFn: () => fetchAll((c) => api.projects.shootDays(uuid, c)),
  });

export const useCameras = (uuid: string) =>
  useQuery({
    queryKey: keys.cameras(uuid),
    queryFn: () => fetchAll((c) => api.projects.cameras(uuid, c)),
  });

export const useRolls = (uuid: string) =>
  useQuery({
    queryKey: keys.rolls(uuid),
    queryFn: () => fetchAll((c) => api.projects.rolls(uuid, c)),
  });

/**
 * Every page of a list. On the first load each page is shown as it arrives, with the running
 * count under `progressKey` (null once done); a refetch swaps the whole list in at the end, so a
 * list already on screen never shrinks back to one page.
 */
export async function streamAll<T>(
  client: QueryClient,
  key: { data: readonly unknown[]; progress: readonly unknown[] },
  fetchPage: PageFetcher<T>,
  signal?: AbortSignal,
): Promise<T[]> {
  const stream = client.getQueryData(key.data) === undefined;
  const onPage = (rows: T[], done: boolean) => {
    if (done) return;
    client.setQueryData(key.data, rows);
    client.setQueryData(key.progress, rows.length);
  };
  try {
    return await fetchAll(fetchPage, stream ? onPage : undefined, signal);
  } finally {
    // A cancelled load leaves the count to the fetch that replaced it.
    if (!signal?.aborted) client.setQueryData(key.progress, null);
  }
}

export const useClips = (uuid: string) => {
  const client = useQueryClient();
  return useQuery({
    queryKey: keys.clips(uuid),
    queryFn: ({ signal }) =>
      streamAll<Clip>(
        client,
        { data: keys.clips(uuid), progress: keys.clipsLoading(uuid) },
        (c) => api.projects.clips(uuid, c),
        signal,
      ),
  });
};

/** How many clips have arrived while the first load is still fetching pages, else null. */
export const useClipsLoading = (uuid: string): number | null =>
  useQuery<number | null>({ queryKey: keys.clipsLoading(uuid), queryFn: skipToken }).data ?? null;

export const useOffloads = (project: string) =>
  useQuery({
    queryKey: keys.offloads(project),
    queryFn: () => fetchAll((c) => api.offloads.list(project, c)),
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
    queryFn: () => fetchAll((c) => api.issues.forOffload(uuid, c)),
  });

/** Empty when this workstation has no id set (the server needs X-WAH-Workstation). */
export const useWorkstationMounts = () =>
  useQuery({ queryKey: keys.mounts, queryFn: api.system.mounts, retry: false });

export const usePresets = () =>
  useQuery({ queryKey: keys.presets, queryFn: () => fetchAll(api.proxies.presets) });

/** The newest 100 jobs: the queue screen shows recent work, not the project's whole history. */
export const useProxyJobs = (project: string) =>
  useQuery({
    queryKey: keys.proxyJobs(project),
    queryFn: () => api.proxies.jobs(project).then((page) => page.items),
  });

export const useRenderNodes = () =>
  useQuery({ queryKey: keys.renderNodes, queryFn: () => fetchAll(api.proxies.renderNodes) });

/** Local to this workstation (main process reads /Volumes); not a server call. */
export const useVolumes = () =>
  useQuery({
    queryKey: keys.volumes,
    queryFn: () => bridge().volumes.list(),
    refetchInterval: 5_000,
  });

export const useSettings = () =>
  useQuery({ queryKey: keys.settings, queryFn: () => bridge().settings.get() });
