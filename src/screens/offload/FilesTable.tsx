import { memo, useMemo, useState, type MouseEvent } from "react";
import { ChevronDown, ChevronRight, File, Folder } from "lucide-react";
import { HeaderCheckbox, RowCheckbox } from "@/components/list/Checkboxes";
import { SelectionSummary } from "@/components/list/ListToolbar";
import { Search } from "@/components/ui/Field";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import type { PlanFiles } from "@/api/types";
import { formatBytes } from "@/lib/format";
import { textMatcher } from "@/lib/textFilter";
import { useSelection } from "@/lib/useSelection";
import {
  buildTree,
  flatRows,
  skippedFiles,
  treeRows,
  type FolderNode,
  type TreeRow,
} from "./fileTree";
import type { PlanItem } from "./planItems";
import { dayName, type Setup } from "./setup";
import { TagPanel } from "./TagPanel";
import { effectiveTag } from "./tagging";
import type { Wizard } from "./useWizard";

// The scanned files as a folder tree: pick folders or single files, then tag or skip them.

/** More rows than this are slow to draw: filter, or tag the folder instead. */
const MAX_ROWS = 500;

/** Folders that only hold one folder start open. */
function firstOpen(root: FolderNode): Set<string> {
  const open = new Set<string>();
  let node = root;
  while (node.folders.length === 1 && node.items.length === 0) {
    node = node.folders[0];
    open.add(`${node.path}/`);
  }
  return open;
}

function useRows(items: PlanItem[]) {
  const tree = useMemo(() => buildTree(items), [items]);
  const [open, setOpen] = useState<ReadonlySet<string>>(() => firstOpen(tree));
  const [query, setQuery] = useState("");
  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const rows = useMemo(() => {
    if (!query.trim()) return treeRows(tree, open);
    const match = textMatcher(query);
    return flatRows(items.filter((item) => match(item.search)));
  }, [items, tree, open, query]);
  return { rows, open, toggle, query, setQuery };
}

const MAX_KINDS = 2;

/** One kind of file and where it goes, e.g. "Original camera files → Original video". */
function kindText(kind: PlanFiles, setup: Setup): string {
  const tag = kind.asset_type ? setup.typeLabel(kind.asset_type) : "No asset type yet";
  if (kind.action === "in_place") return `${tag} → left in place`;
  if (kind.path_templates.length > 0)
    return `${tag} → ${kind.path_templates.map(setup.pathLabel).join(" + ")}`;
  return kind.asset_type ? `${tag} → no path yet` : tag;
}

/** The kinds in a row; those with nowhere to go are marked. */
function rowKinds({ lookup, setup }: Wizard, path: string) {
  const kinds = lookup(path).filter((kind) => kind.action !== "skip");
  const shown = kinds.slice(0, MAX_KINDS).map((kind) => ({
    text: kindText(kind, setup),
    todo: kind.action !== "in_place" && kind.path_templates.length === 0,
  }));
  const more = kinds.length - shown.length;
  return more > 0 ? [...shown, { text: `and ${more} more`, todo: false }] : shown;
}

/** What the user set on a row besides its tag and path. */
function detailText({ form, setup }: Wizard, path: string): string {
  const tag = effectiveTag(form.tags, path);
  const day = setup.days.find((d) => d.uuid === tag.shoot_day_uuid);
  const camera = setup.cameras.find((c) => c.uuid === tag.camera_uuid);
  return [
    tag.keep === "together" && "without its folders",
    day && dayName(day),
    camera && `Cam ${camera.label}`,
    tag.roll && `Roll ${tag.roll}`,
    tag.lang,
    tag.workflows?.map(setup.workflowLabel).join(" + "),
  ]
    .filter(Boolean)
    .join(" · ");
}

interface RowProps {
  row: TreeRow;
  selected: boolean;
  open: boolean;
  kinds: ReturnType<typeof rowKinds>;
  detail: string;
  skipped: number;
  onClick: (id: string, e: MouseEvent) => void;
  onToggle: (id: string) => void;
}

function NameCell({ row, open, onToggle }: Pick<RowProps, "row" | "open" | "onToggle">) {
  const Arrow = open ? ChevronDown : ChevronRight;
  return (
    <span className="flex items-center gap-1.5" style={{ paddingLeft: row.depth * 14 }}>
      {row.item ? (
        <File size={13} className="ml-[17px] shrink-0 text-faint" />
      ) : (
        <>
          <button
            type="button"
            aria-label={`${open ? "Close" : "Open"} ${row.name}`}
            className="text-muted hover:text-fg"
            onClick={(e) => {
              e.stopPropagation();
              onToggle(row.id);
            }}
          >
            <Arrow size={13} />
          </button>
          <Folder size={13} className="shrink-0 text-muted" />
        </>
      )}
      <span className="break-all">{row.name}</span>
    </span>
  );
}

const Row = memo(function Row(props: RowProps) {
  const { row, selected, kinds, detail, skipped, onClick } = props;
  const all = skipped === row.files;
  return (
    <Tr selected={selected} onClick={(e) => onClick(row.id, e)}>
      <Td className="w-8">
        <RowCheckbox label={row.name} checked={selected} onClick={(e) => onClick(row.id, e)} />
      </Td>
      <Td className={all ? "font-mono text-xs text-faint line-through" : "font-mono text-xs"}>
        <NameCell row={row} open={props.open} onToggle={props.onToggle} />
      </Td>
      <Td className="text-xs">
        {!all &&
          kinds.map((kind) => (
            <div key={kind.text} className={kind.todo ? "text-warn" : undefined}>
              {kind.text}
            </div>
          ))}
        {!all && detail && <div className="text-muted">{detail}</div>}
        {skipped > 0 && <div className="text-faint">{all ? "Skipped" : `${skipped} skipped`}</div>}
      </Td>
      <Td className="text-right tabular-nums text-muted">{row.files.toLocaleString("en-US")}</Td>
      <Td className="text-right tabular-nums text-muted">{formatBytes(row.bytes)}</Td>
    </Tr>
  );
});

export function FilesTable({ w }: { w: Wizard }) {
  const { items, form } = w;
  const { rows, open, toggle, query, setQuery } = useRows(items);
  const shown = useMemo(() => rows.slice(0, MAX_ROWS), [rows]);
  const visibleIds = useMemo(() => shown.map((row) => row.id), [shown]);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set<string>());
  const selection = useSelection({ visibleIds, selected, onChange: setSelected });
  const skipped = useMemo(() => skippedFiles(items, form.skipped), [items, form.skipped]);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-3">
        <div className="w-64">
          <Search value={query} onChange={setQuery} placeholder="Find files… (* and ?)" />
        </div>
        <SelectionSummary selection={selection} />
      </div>
      {selected.size > 0 && (
        <TagPanel w={w} selected={selected} onDone={() => setSelected(new Set())} />
      )}
      <div
        className="max-h-80 overflow-auto rounded-md border border-line focus:outline-none"
        tabIndex={0}
        onKeyDown={selection.onKeyDown}
      >
        <Table>
          <thead>
            <tr>
              <Th className="w-8">
                <HeaderCheckbox selection={selection} />
              </Th>
              <Th>Name</Th>
              <Th>Asset type and path</Th>
              <Th className="text-right">Files</Th>
              <Th className="text-right">Size</Th>
            </tr>
          </thead>
          <tbody>
            {shown.map((row) => (
              <Row
                key={row.id}
                row={row}
                selected={selected.has(row.id)}
                open={open.has(row.id)}
                kinds={rowKinds(w, row.tagPath)}
                detail={detailText(w, row.tagPath)}
                skipped={skipped.get(row.id) ?? 0}
                onClick={selection.click}
                onToggle={toggle}
              />
            ))}
          </tbody>
        </Table>
      </div>
      {rows.length > shown.length && (
        <p className="text-[11px] text-faint">
          Showing the first {MAX_ROWS} of {rows.length.toLocaleString("en-US")} rows. Find files by
          name, or change their folder.
        </p>
      )}
    </div>
  );
}
