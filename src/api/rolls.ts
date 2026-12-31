import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { CatalogAsset, RollRequest } from "../../shared/rolls";
import { bridge, request } from "./client";
import { keys } from "./keys";
import { fetchAll } from "./paging";
import type { Page } from "./types";

// One roll into the generic asset system (/api/v2).

/** Every asset of a type, e.g. all projects. */
export const useCatalogAssets = (type: string) =>
  useQuery({
    queryKey: keys.catalogAssets(type),
    queryFn: () =>
      fetchAll((cursor) =>
        request<Page<CatalogAsset>>({
          method: "GET",
          api: "v2",
          path: "/assets",
          query: { type, cursor },
        }),
      ),
  });

export function useStartRoll() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (roll: RollRequest) => bridge().rolls.start(roll),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.copydJobs }),
  });
}

/** How sending each roll went, kept up to date. */
export function useRollResults() {
  const client = useQueryClient();
  useEffect(
    () =>
      bridge().rolls.onResult(() => {
        void client.invalidateQueries({ queryKey: keys.rollResults });
      }),
    [client],
  );
  return useQuery({ queryKey: keys.rollResults, queryFn: () => bridge().rolls.results() });
}
