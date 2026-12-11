import { useMutation, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { useToast } from "@/components/ui/Toast";
import type { LauncherSettings } from "../../shared/bridge";
import { bridge, errorMessage } from "./client";
import * as api from "./endpoints";
import { keys } from "./keys";
import type { OffloadRegister, ProjectCreate, ProxyJobCreate } from "./types";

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

export const useCancelOffload = (project: string) =>
  useAction((uuid: string) => api.offloads.cancel(uuid), "Offload canceled", [
    keys.offloads(project),
  ]);

/** Restart in OffShoot first, then record the new attempt on the server (dev-docs/03 §Retry). */
export const useRetryOffload = (project: string) =>
  useAction(
    async ({ uuid, label, transferId }: { uuid: string; label: string; transferId: string }) => {
      await bridge().offshoot.restartTransfer(transferId);
      return api.offloads.retry(uuid, label);
    },
    "Retry started",
    [keys.offloads(project), ["offload"]],
  );

/**
 * The offload flow from dev-docs/03: scan the card, register the manifest with the server, then
 * hand the source and destinations to OffShoot. Progress after that arrives via hook events.
 */
export const useStartOffload = (project: string) =>
  useAction(
    async (req: Omit<OffloadRegister, "manifest">) => {
      const manifest = await bridge().card.scan(req.source_root);
      const offload = await api.offloads.register({ ...req, manifest });
      await bridge().offshoot.startOffload({
        offload_uuid: offload.uuid,
        source_root: req.source_root,
        source_label: req.roll_name,
        destinations: offload.destinations.map((d) => d.absolute_destination_path),
      });
      return offload;
    },
    "Offload started",
    [keys.offloads(project), keys.rolls(project)],
  );

export const useAcknowledgeIssue = () =>
  useAction((uuid: string) => api.issues.acknowledge(uuid), "Issue acknowledged", [["offload"]]);

export const useAcceptIssue = () =>
  useAction(
    ({ uuid, note }: { uuid: string; note: string }) => api.issues.accept(uuid, note),
    "Issue accepted",
    [["offload"]],
  );

export const useCreateProxyJob = (project: string) =>
  useAction((body: ProxyJobCreate) => api.proxies.createJob(body), "Proxy job queued", [
    keys.proxyJobs(project),
    keys.clips(project),
  ]);

export const useCancelProxyJob = (project: string) =>
  useAction((uuid: string) => api.proxies.cancelJob(uuid), "Job canceled", [
    keys.proxyJobs(project),
  ]);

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
    onSuccess: (settings) => client.setQueryData(keys.settings, settings),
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
