import type { ReactNode } from "react";
import { Search, Select } from "@/components/ui/Field";
import type { ListFilter } from "@/lib/useListFilter";
import type { Selection } from "@/lib/useSelection";

const LINK = "text-accent hover:underline disabled:pointer-events-none disabled:text-faint";

function FacetSelects<T>({ filter }: { filter: ListFilter<T> }) {
  return filter.options.map(({ facet, choices }) => (
    <Select
      key={facet.key}
      aria-label={facet.allLabel}
      value={filter.values[facet.key] ?? ""}
      onChange={(e) => filter.setFacet(facet.key, e.target.value)}
      className="h-7 w-auto max-w-48 text-xs"
    >
      <option value="">{facet.allLabel}</option>
      {choices.map((c) => (
        <option key={c.value} value={c.value}>
          {c.label}
        </option>
      ))}
    </Select>
  ));
}

/** Text filter, facet dropdowns, "showing X of Y" and Clear filters. */
export function FilterControls<T>({
  filter,
  placeholder = "Filter… (* and ? wildcards)",
  active = filter.active,
  onClear = filter.clear,
  children,
}: {
  filter: ListFilter<T>;
  placeholder?: string;
  /** Override when the screen has its own filters too (e.g. the roll tree). */
  active?: boolean;
  onClear?: () => void;
  /** Extra status shown at the end of the row (e.g. a loading hint). */
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Search value={filter.query} onChange={filter.setQuery} placeholder={placeholder} />
      <FacetSelects filter={filter} />
      <span className="text-[11px] text-faint tabular-nums">
        {`Showing ${filter.shown.length} of ${filter.total}`}
      </span>
      {active && (
        <button type="button" className={`text-[11px] ${LINK}`} onClick={onClear}>
          Clear filters
        </button>
      )}
      {children}
    </div>
  );
}

/** "N selected (M hidden by filters)" with Select all / None for the shown rows. */
export function SelectionSummary({
  selection,
  noun = "selected",
}: {
  selection: Selection;
  noun?: string;
}) {
  return (
    <div className="flex items-center gap-3 text-[11px] text-muted" aria-live="polite">
      <span className="tabular-nums">
        {`${selection.count} ${noun}`}
        {selection.hidden > 0 && (
          <span className="text-faint">{` (${selection.hidden} hidden by filters)`}</span>
        )}
      </span>
      <button
        type="button"
        className={LINK}
        onClick={selection.selectAll}
        disabled={selection.header === "all"}
      >
        Select all
      </button>
      <button
        type="button"
        className={LINK}
        onClick={selection.selectNone}
        disabled={selection.header === "none"}
      >
        None
      </button>
    </div>
  );
}
