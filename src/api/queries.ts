import { useQuery } from "@tanstack/react-query";
import { isOlder } from "@/lib/version";
import { bridge } from "./client";
import * as api from "./endpoints";
import { keys } from "./keys";

export const useHealth = () =>
  useQuery({ queryKey: keys.health, queryFn: api.system.health, refetchInterval: 30_000 });

export const useStorageRoots = () =>
  useQuery({ queryKey: keys.storageRoots, queryFn: api.storageRoots });

export const useSettings = () =>
  useQuery({ queryKey: keys.settings, queryFn: () => bridge().settings.get() });

export const useVersion = () =>
  useQuery({ queryKey: keys.version, queryFn: () => bridge().getVersion() });

/** The version the server needs, when this one is too old for it. */
export function useUpdateRequired(): string | null {
  const version = useVersion().data;
  const minimum = useHealth().data?.min_client_version;
  return version && minimum && isOlder(version, minimum) ? minimum : null;
}
