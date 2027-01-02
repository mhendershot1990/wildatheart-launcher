import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/components/ui/Toast";
import type { LauncherSettings } from "../../shared/bridge";
import { bridge, errorMessage } from "./client";
import * as api from "./endpoints";
import { keys } from "./keys";

export function useChangePassword() {
  const toast = useToast();
  return useMutation({
    mutationFn: ({ current, next }: { current: string; next: string }) =>
      api.system.changePassword(current, next),
    onSuccess: () => toast("Password changed"),
    onError: (err) => toast(errorMessage(err), "error"),
  });
}

export function useUpdateSettings() {
  const client = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: (patch: Partial<LauncherSettings>) => bridge().settings.update(patch),
    onSuccess: (settings) => client.setQueryData(keys.settings, settings),
    onError: (err) => toast(errorMessage(err), "error"),
  });
}

/** Runs a bridge call, and shows its error as a toast. */
export function useBridgeAction() {
  const toast = useToast();
  return (fn: () => Promise<unknown>) => () => {
    fn().catch((err: unknown) => toast(errorMessage(err), "error"));
  };
}
