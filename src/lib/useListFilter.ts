import { useCallback, useMemo, useState } from "react";
import { textMatcher } from "./textFilter";

/** A dropdown filter on one property of a row ("" = any value). */
export interface Facet<T> {
  key: string;
  /** What the dropdown shows when no value is picked, e.g. "All statuses". */
  allLabel: string;
  value: (item: T) => string | null | undefined;
  /** How a value is shown in the dropdown (defaults to the value itself). */
  display?: (value: string) => string;
}

export interface FacetOption {
  value: string;
  label: string;
}

export interface ListFilterOptions<T> {
  /** The strings the text filter searches, e.g. clip name and path. */
  text: (item: T) => ReadonlyArray<string | null>;
  facets: ReadonlyArray<Facet<T>>;
  /** A filter the screen owns (e.g. the roll tree), applied with the others. */
  extra?: (item: T) => boolean;
}

export interface ListFilter<T> {
  query: string;
  setQuery: (q: string) => void;
  values: Readonly<Record<string, string>>;
  setFacet: (key: string, value: string) => void;
  /** Each facet's choices, from the values present in the full list. */
  options: ReadonlyArray<{ facet: Facet<T>; choices: FacetOption[] }>;
  /** Rows passing every filter, in their original order. */
  shown: T[];
  total: number;
  /** True when the text filter or any facet is set (not counting `extra`). */
  active: boolean;
  clear: () => void;
}

function facetChoices<T>(items: readonly T[], facet: Facet<T>): FacetOption[] {
  const seen = new Set<string>();
  for (const item of items) {
    const v = facet.value(item);
    if (v) seen.add(v);
  }
  const show = facet.display ?? ((v: string) => v);
  return [...seen]
    .map((value) => ({ value, label: show(value) }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

export function useListFilter<T>(items: readonly T[], opts: ListFilterOptions<T>): ListFilter<T> {
  const { text, facets, extra } = opts;
  const [query, setQuery] = useState("");
  const [values, setValues] = useState<Record<string, string>>({});
  const setFacet = useCallback((key: string, value: string) => {
    setValues((v) => ({ ...v, [key]: value }));
  }, []);
  const clear = useCallback(() => {
    setQuery("");
    setValues({});
  }, []);

  const options = useMemo(
    () => facets.map((facet) => ({ facet, choices: facetChoices(items, facet) })),
    [items, facets],
  );
  const shown = useMemo(() => {
    const matchText = textMatcher(query);
    const picked = facets.filter((f) => values[f.key]);
    return items.filter(
      (item) =>
        (!extra || extra(item)) &&
        picked.every((f) => f.value(item) === values[f.key]) &&
        matchText(text(item)),
    );
  }, [items, query, values, facets, text, extra]);

  const active = query.trim() !== "" || Object.values(values).some(Boolean);
  return {
    query,
    setQuery,
    values,
    setFacet,
    options,
    shown,
    total: items.length,
    active,
    clear,
  };
}
