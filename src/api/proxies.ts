import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { bridge } from "./client";
import { keys } from "./keys";

// Proxies made by this Mac's Resolve after a copy (dev-docs/20).

export const useProxySetup = (enabled: boolean) =>
  useQuery({
    queryKey: keys.proxySetup,
    queryFn: () => bridge().copies.proxySetup(),
    enabled,
    staleTime: 0,
  });

export const useProxyState = (jobId: string, enabled: boolean) =>
  useQuery({
    queryKey: keys.proxyState(jobId),
    queryFn: () => bridge().copies.proxyState(jobId),
    enabled,
    staleTime: 0,
    refetchInterval: ({ state: { data } }) =>
      data?.state === "done" || data?.state === "failed" ? false : 2_000,
  });

export function useProxyAction(jobId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (action: "makeAgain" | "stopMaking") => bridge().copies[action](jobId),
    onSettled: () => client.invalidateQueries({ queryKey: keys.proxyState(jobId) }),
  });
}
