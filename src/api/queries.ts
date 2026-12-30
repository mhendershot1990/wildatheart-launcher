import { skipToken, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { bridge } from "./client";
import { markLocations } from "@/lib/locations";
import * as api from "./endpoints";
import { keys } from "./keys";
import { useThisMac } from "./thisMac";
import { fetchAll, type PageFetcher } from "./paging";
import type { Clip, PathTemplate } from "./types";

// List queries follow `next_cursor` through every page (src/api/paging.ts), so screens and their
// filters always see the whole list, not just the first page.

export const useHealth = () =>
  useQuery({ queryKey: keys.health, queryFn: api.system.health, refetchInterval: 30_000 });

export const useProjects = () =>
  useQuery({
    queryKey: keys.projects,
    queryFn: () => fetchAll((c) => api.projects.list(undefined, c)),
  });

export const useProjectFields = () =>
  useQuery({ queryKey: keys.projectFields, queryFn: api.projectFields.list });

export const useProject = (uuid: string) =>
  useQuery({ queryKey: keys.project(uuid), queryFn: () => api.projects.get(uuid) });

export const useShootDays = (uuid: string) =>
  useQuery({
    queryKey: keys.shootDays(uuid),
    queryFn: () => fetchAll((c) => api.projects.shootDays(uuid, c)),
  });

export const usePathTemplates = (uuid: string, type: PathTemplate["type"]) =>
  useQuery({
    queryKey: keys.pathTemplates(uuid, type),
    queryFn: () => api.projects.pathTemplates(uuid, type),
  });

export const useWorkflows = (uuid: string) =>
  useQuery({ queryKey: keys.workflows(uuid), queryFn: () => api.projects.workflows(uuid) });

export const useStudioWorkflows = () =>
  useQuery({ queryKey: keys.studioWorkflows, queryFn: api.pipeline.workflows });

export const useStorageRoots = () =>
  useQuery({ queryKey: keys.storageRoots, queryFn: api.pipeline.storageRoots });

export const useAssetTypes = () =>
  useQuery({ queryKey: keys.assetTypes, queryFn: api.pipeline.assetTypes });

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

/** One clip with its rendered proxies (the list rows don't carry them). */
export const useClip = (uuid: string) =>
  useQuery({ queryKey: keys.clip(uuid), queryFn: () => api.clips.get(uuid) });

export const useOffloads = (project: string) =>
  useQuery({
    queryKey: keys.offloads(project),
    queryFn: () => fetchAll((c) => api.offloads.list(project, c)),
  });

/** Fixed once a copy job is made. */
export const useJobPlan = (copyJob: string) =>
  useQuery({
    queryKey: keys.jobPlan(copyJob),
    queryFn: () => api.offloads.jobPlan(copyJob),
    staleTime: Infinity,
  });

export const useOffloadIssues = (uuid: string) =>
  useQuery({
    queryKey: keys.issues(uuid),
    queryFn: () => fetchAll((c) => api.issues.forOffload(uuid, c)),
  });

/** Local to this Mac (main process reads /Volumes); the location folders come from the server. */
export const useVolumes = () => {
  const folders = useThisMac().data?.mounts ?? [];
  return useQuery({
    queryKey: keys.volumes,
    queryFn: () => bridge().volumes.list(),
    refetchInterval: 5_000,
    select: (volumes) => markLocations(volumes, folders),
  });
};

export const useSettings = () =>
  useQuery({ queryKey: keys.settings, queryFn: () => bridge().settings.get() });
