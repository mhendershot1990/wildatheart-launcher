import { useMemo } from "react";
import type { Lookups } from "@/api/lookups";
import type { Clip } from "@/api/types";
import { labelFor } from "@/lib/status";
import type { Facet } from "@/lib/useListFilter";

const status: Facet<Clip> = {
  key: "status",
  allLabel: "All statuses",
  value: (c) => c.status,
  display: labelFor,
};

const metadata: Facet<Clip> = {
  key: "metadata",
  allLabel: "All metadata",
  value: (c) => c.metadata_status,
  display: (v) => `Metadata ${labelFor(v).toLowerCase()}`,
};

const codec: Facet<Clip> = { key: "codec", allLabel: "All codecs", value: (c) => c.codec };

/**
 * The text filter and facets for a clip list. The text filter matches the clip name and its
 * roll's name. `withRoll` adds a roll dropdown, for lists without the roll tree beside them.
 */
export function useClipFilterOptions(lookups: Lookups, withRoll: boolean) {
  return useMemo(() => {
    const rollName = (c: Clip) => lookups.roll(c.roll_uuid)?.name ?? null;
    const roll: Facet<Clip> = { key: "roll", allLabel: "All rolls", value: rollName };
    return {
      text: (c: Clip) => [c.clip_name, rollName(c)],
      facets: withRoll ? [status, metadata, codec, roll] : [status, metadata, codec],
    };
  }, [lookups, withRoll]);
}

/** Clip uuids in list order (memoised, for useSelection). */
export function useClipIds(clips: readonly Clip[]): string[] {
  return useMemo(() => clips.map((c) => c.uuid), [clips]);
}
