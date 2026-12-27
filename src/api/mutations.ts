import { useMutation, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { useToast } from "@/components/ui/Toast";
import type { LauncherSettings } from "../../shared/bridge";
import { bridge, errorMessage } from "./client";
import * as api from "./endpoints";
import { keys } from "./keys";
import type { ResolveJobSend } from "./resolveTypes";
import type { ProjectCreate, ProjectUpdate, ShootDayCreate } from "./types";

/** A mutation that toasts on success/failure and refreshes the given queries. */
function useAction<A, R>(fn: (args: A) => Promise<R>, done: string, invalidate: QueryKey[] = []) {
  const client = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      toast(done);
      for (const key of invalidate) void client.invalidateQueries({ queryKey: key });
    },
    onError: (err) => toast(errorMessage(err), "error"),
  });
}

export const useCreateProject = () =>
  useAction((body: ProjectCreate) => api.projects.create(body), "Project created", [keys.projects]);

/** PATCH /projects/{uuid} from Edit project: only the keys that changed. */
export const useUpdateProject = (project: string) =>
  useAction(
    ({ body, version }: { body: ProjectUpdate; version: number }) =>
      api.projects.update(project, body, version),
    "Project updated",
    [keys.projects, keys.folderPreview, keys.planPreview],
  );

const offloadKeys = (project: string) => [keys.offloads(project), ["offload"], ["copyd"]];

/**
 * Cancels an offload, or one of its copy jobs: the copies running here, then the server's record.
 * With none here (or on another workstation) only the server is told.
 */
export const useCancelOffload = (project: string) =>
  useAction(
    async ({ uuid, jobIds }: { uuid: string; jobIds: string[] }) => {
      if (jobIds.length > 0) return bridge().copyd.cancel(uuid, jobIds);
      await api.offloads.cancel(uuid);
    },
    "Offload canceled",
    offloadKeys(project),
  );

export const useCancelCopyJob = (project: string) =>
  useAction(
    async ({ uuid, jobIds }: { uuid: string; jobIds: string[] }) => {
      if (jobIds.length > 0) return bridge().copyd.cancelJob(uuid, jobIds);
      await api.offloads.cancelJob(uuid);
    },
    "Copy job canceled",
    offloadKeys(project),
  );

export const useResolvePart = (project: string) =>
  useAction(
    ({ uuid, send }: { uuid: string; send: boolean }) => api.offloads.resolvePart(uuid, send),
    "Resolve step updated",
    [...offloadKeys(project), keys.resolveWaiting],
  );

/**
 * Retry one copy job (dev-docs/03 Resolving issues): wah-copyd re-runs the failed files, then the
 * server opens the next destination attempt. One label retries that destination only.
 */
export const useRetryCopyJob = (project: string) =>
  useAction(
    ({ uuid, jobId, label }: { uuid: string; jobId: string; label?: string }) =>
      bridge().copyd.retry(uuid, jobId, label),
    "Retry started",
    offloadKeys(project),
  );

/** The copy queue of this workstation. */
export const useMoveCopyJob = () =>
  useAction(
    ({ jobId, direction }: { jobId: string; direction: "up" | "down" }) =>
      bridge().copyd.moveJob(jobId, direction),
    "Queue changed",
    [keys.copyQueue],
  );

export const useMoveResolveJob = () =>
  useAction(
    ({ uuid, before }: { uuid: string; before: string | null }) => api.resolve.move(uuid, before),
    "Queue changed",
    [["resolve-jobs"]],
  );

export const useSetAgentKey = () =>
  useAction((key: string) => bridge().copyd.setAgentKey(key), "Copy agent key saved", [["copyd"]]);

export const useAcknowledgeIssue = () =>
  useAction((uuid: string) => api.issues.acknowledge(uuid), "Issue acknowledged", [["offload"]]);

export const useAcceptIssue = () =>
  useAction(
    ({ uuid, note }: { uuid: string; note: string }) => api.issues.accept(uuid, note),
    "Issue accepted",
    [["offload"]],
  );

/** POST /resolve-jobs: the server queues one job per shoot day. */
export const useSendResolveJob = () =>
  useAction((body: ResolveJobSend) => api.resolve.send(body), "Sent to Resolve", [
    ["resolve-jobs"],
  ]);

export const useCreateShootDay = (project: string) =>
  useAction(
    (body: ShootDayCreate) => api.projects.createShootDay(project, body),
    "Shoot day added",
    [keys.shootDays(project)],
  );

export const useCreateCamera = (project: string) =>
  useAction((label: string) => api.projects.createCamera(project, { label }), "Camera added", [
    keys.cameras(project),
  ]);

/** PATCH /projects/{uuid} `fields` (producers and admins), then re-check any plan preview. */
export const useSetProjectFields = (project: string) =>
  useAction(
    ({ fields, version }: { fields: Record<string, string>; version: number }) =>
      api.projects.update(project, { fields }, version),
    "Project updated",
    [keys.project(project), keys.planPreview],
  );

export const useCancelResolveJob = () =>
  useAction((uuid: string) => api.resolve.cancel(uuid), "Job canceled", [["resolve-jobs"]]);

export const useEjectVolume = () =>
  useAction((mountPath: string) => bridge().volumes.eject(mountPath), "Ejected", [keys.volumes]);

export const useChangePassword = () =>
  useAction(
    ({ current, next }: { current: string; next: string }) =>
      api.system.changePassword(current, next),
    "Password changed",
  );

export function useUpdateSettings() {
  const client = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: (patch: Partial<LauncherSettings>) => bridge().settings.update(patch),
    onSuccess: (settings) => {
      client.setQueryData(keys.settings, settings);
      // The Resolve checks read resolveAppPath and the workstation id.
      void client.invalidateQueries({ queryKey: keys.resolveStatus });
    },
    onError: (err) => toast(errorMessage(err), "error"),
  });
}

/** Wraps a bridge call that may not be implemented yet, surfacing its error as a toast. */
export function useBridgeAction() {
  const toast = useToast();
  return (fn: () => Promise<unknown>, done?: string) => () => {
    fn().then(
      () => done && toast(done),
      (err: unknown) => toast(errorMessage(err), "error"),
    );
  };
}
