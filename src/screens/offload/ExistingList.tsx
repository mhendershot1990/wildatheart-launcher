import { FilterControls } from "@/components/list/ListToolbar";
import { Table, Td, Th } from "@/components/ui/Table";
import { formatBytes } from "@/lib/format";
import { basename } from "@/lib/textFilter";
import { useListFilter, type Facet } from "@/lib/useListFilter";
import type { ExistingTarget } from "../../../shared/copyd";

// The planned files already at a destination, filterable by name, state and destination.

/** Rows drawn at once: filter to see others (10k+ rows would make the dialog crawl). */
const SHOWN_ROWS = 500;

const stateOf = (e: ExistingTarget) =>
  e.on.some((o) => o.state === "different") ? "Different" : "Identical";

const FILTERS = {
  text: (e: ExistingTarget) => [e.path, e.target, basename(e.path)],
  facets: [
    { key: "state", allLabel: "Identical and different", value: stateOf },
    {
      key: "dest",
      allLabel: "All destinations",
      // The destinations a row is on, e.g. "NAS + SHUTTLE_07".
      value: (e) => e.on.map((o) => o.label).join(" + "),
    },
  ] satisfies Array<Facet<ExistingTarget>>,
};

function Row({ entry }: { entry: ExistingTarget }) {
  return (
    <tr>
      <Td className="font-mono break-all">{entry.path}</Td>
      <Td className="font-mono break-all text-muted">{entry.target}</Td>
      <Td className="text-muted">
        {entry.on.map((o) => (
          <div key={o.label} className={o.state === "different" ? "text-warn" : undefined}>
            {o.label}: {o.state} · {formatBytes(o.size)}
          </div>
        ))}
      </Td>
    </tr>
  );
}

export function ExistingList({ existing }: { existing: ExistingTarget[] }) {
  const filter = useListFilter(existing, FILTERS);
  const rows = filter.shown.slice(0, SHOWN_ROWS);
  return (
    <div className="flex flex-col gap-2">
      <FilterControls filter={filter} placeholder="Filter files… (* and ? wildcards)" />
      <div className="max-h-56 overflow-auto rounded-md border border-line">
        <Table>
          <thead>
            <tr>
              <Th>File on the card</Th>
              <Th>At the destination</Th>
              <Th>Already there</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((e) => (
              <Row key={e.path} entry={e} />
            ))}
          </tbody>
        </Table>
      </div>
      {filter.shown.length > rows.length && (
        <p className="text-[11px] text-faint">
          The first {SHOWN_ROWS} are listed: filter to find others.
        </p>
      )}
    </div>
  );
}
