import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/components/ui/Toast";
import { ApiError, bridge, errorMessage } from "./client";
import { thisMac } from "./endpoints";
import { keys } from "./keys";
import type { Workstation, WorkstationUpdate } from "./resolveTypes";

// This Mac on the server: it adds itself after sign-in, and its owner sets it up in Settings.

/** Adds this Mac to the server. True once tried; people who can't offload are refused. */
export function useRegisterThisMac(enabled: boolean): boolean {
  const client = useQueryClient();
  const registration = useQuery({
    queryKey: ["this-mac-registration"],
    queryFn: async () => {
      const result = await bridge().thisMac.register();
      if (!result.ok) throw new ApiError(result.status, result.error);
      client.setQueryData(keys.thisMac, result.data as Workstation);
      void client.invalidateQueries({ queryKey: keys.settings });
      return true;
    },
    enabled,
    retry: false,
    staleTime: Infinity,
  });
  return registration.isFetched;
}

export const useThisMac = () =>
  useQuery({ queryKey: keys.thisMac, queryFn: thisMac.get, retry: false });

/** Which of these folders can be reached right now. */
export const useConnectedFolders = (folders: string[]) =>
  useQuery({
    queryKey: keys.connectedFolders(folders),
    queryFn: () => bridge().thisMac.connected(folders),
    refetchInterval: 5_000,
  });

function useThisMacChange<A>(change: (args: A) => Promise<unknown>) {
  const client = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: change,
    onSuccess: () => {
      toast("Saved");
      for (const queryKey of [keys.thisMac, keys.planPreview, keys.workstations])
        void client.invalidateQueries({ queryKey });
    },
    onError: (err) => toast(errorMessage(err), "error"),
  });
}

export const useUpdateThisMac = () =>
  useThisMacChange((body: WorkstationUpdate) => thisMac.update(body));

/** Sets this Mac's folder for a location; null clears it. */
export const useSetFolder = () =>
  useThisMacChange(({ location, folder }: { location: string; folder: string | null }) =>
    folder === null ? thisMac.clearFolder(location) : thisMac.setFolder(location, folder),
  );
