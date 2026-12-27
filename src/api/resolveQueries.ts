import { useQuery } from "@tanstack/react-query";
import { bridge } from "./client";
import * as api from "./endpoints";
import { keys } from "./keys";
import type { ResolveJobItem } from "./resolveTypes";

// Resolve: server config and jobs (GET /render-presets, /resolve-jobs), and this
// Mac's Resolve install (resolve:status in the main process).

export const usePresets = () => useQuery({ queryKey: keys.presets, queryFn: api.resolve.presets });

export const useResolveProjects = (project: string) =>
  useQuery({
    queryKey: keys.resolveProjects(project),
    queryFn: () => api.projects.resolveProjects(project),
  });

/** Jobs only change through workers, and the server's events say so; poll as a fallback. */
const JOB_POLL_MS = 15_000;

/** The project's newest 100 jobs: the queue shows recent work, not the whole history. */
export const useResolveJobs = (project: string) =>
  useQuery({
    queryKey: keys.resolveJobs(project),
    queryFn: () => api.resolve.jobs({ project }).then((page) => page.items),
    refetchInterval: JOB_POLL_MS,
  });

/** Every project's unfinished jobs, in the order they run: the order is shared. */
export const useResolveQueue = () =>
  useQuery({
    queryKey: keys.resolveQueue,
    queryFn: api.resolve.queue,
    refetchInterval: JOB_POLL_MS,
  });

/** Full workflows that join the queue once their own copy is verified. */
export const useResolveWaiting = () =>
  useQuery({
    queryKey: keys.resolveWaiting,
    queryFn: api.resolve.waiting,
    refetchInterval: JOB_POLL_MS,
  });

/** How many recent jobs the Proxies screen reads items from. */
export const ITEM_JOBS = 20;

/**
 * The latest job item per clip, from the project's newest ITEM_JOBS jobs (newest wins). The clip
 * list doesn't say which clips have proxies, so this is how the Proxies screen shows progress.
 */
export const useLatestJobItems = (project: string) =>
  useQuery({
    queryKey: keys.resolveJobItems(project),
    queryFn: async () => {
      const page = await api.resolve.jobs({ project }, ITEM_JOBS);
      const details = await Promise.all(page.items.map((job) => api.resolve.job(job.uuid)));
      const latest = new Map<string, ResolveJobItem & { job: string }>();
      for (const job of details) {
        for (const item of job.items) {
          if (item.role === "video" && !latest.has(item.clip_uuid)) {
            latest.set(item.clip_uuid, { ...item, job: job.uuid });
          }
        }
      }
      return latest;
    },
    refetchInterval: JOB_POLL_MS,
  });

/** Admins only; anyone else gets a 403, which callers treat as "can't tell". */
export const useWorkstations = (enabled: boolean) =>
  useQuery({
    queryKey: keys.workstations,
    queryFn: api.admin.workstations,
    enabled,
    retry: false,
  });

/** Jobs targeted at or claimed by this workstation, newest first (for the worker check). */
export const useStationJobs = (workstation: string) =>
  useQuery({
    queryKey: keys.stationJobs(workstation),
    queryFn: () => api.resolve.jobs({ workstation }, 20).then((page) => page.items),
    enabled: workstation !== "",
    retry: false,
  });

export const useResolveStatus = () =>
  useQuery({
    queryKey: keys.resolveStatus,
    queryFn: () => bridge().resolve.status(),
    refetchInterval: 30_000,
  });
