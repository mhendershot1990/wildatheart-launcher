// Pure multi-select rules shared by every selectable list (see useSelection). Everything here is
// O(rows) at worst, so shift-select stays fast on cards with thousands of files.

export interface ClickModifiers {
  shiftKey: boolean;
  metaKey: boolean;
  ctrlKey: boolean;
}

/** Row ids in the order they're shown, with each id's position for O(1) range lookups. */
export interface VisibleOrder {
  ids: readonly string[];
  index: ReadonlyMap<string, number>;
}

export function visibleOrder(ids: readonly string[]): VisibleOrder {
  return { ids, index: new Map(ids.map((id, i) => [id, i])) };
}

function toggled(selected: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(selected);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

/**
 * The selection after clicking `id`. A plain or ⌘/Ctrl click toggles that row. Shift-click gives
 * every visible row between the anchor (the last row clicked without shift) and `id` the anchor's
 * state: it selects the range after selecting the anchor, and deselects it after deselecting the
 * anchor (e.g. in a list where everything starts selected). With no visible anchor, shift-click
 * falls back to a toggle.
 */
export function clickSelection(
  selected: ReadonlySet<string>,
  id: string,
  anchor: string | null,
  order: VisibleOrder,
  mods: ClickModifiers,
): Set<string> {
  const from = anchor === null ? undefined : order.index.get(anchor);
  const to = order.index.get(id);
  if (!mods.shiftKey || from === undefined || to === undefined) return toggled(selected, id);
  const next = new Set(selected);
  const select = selected.has(order.ids[from]);
  for (let i = Math.min(from, to); i <= Math.max(from, to); i += 1) {
    if (select) next.add(order.ids[i]);
    else next.delete(order.ids[i]);
  }
  return next;
}

export function withAll(selected: ReadonlySet<string>, ids: readonly string[]): Set<string> {
  const next = new Set(selected);
  for (const id of ids) next.add(id);
  return next;
}

export function withoutAll(selected: ReadonlySet<string>, ids: readonly string[]): Set<string> {
  const next = new Set(selected);
  for (const id of ids) next.delete(id);
  return next;
}

export type HeaderState = "none" | "some" | "all";

export interface SelectionCounts {
  /** Selected rows that are currently shown. */
  visible: number;
  /** Selected rows hidden by the current filters. */
  hidden: number;
  header: HeaderState;
}

export function selectionCounts(
  selected: ReadonlySet<string>,
  ids: readonly string[],
): SelectionCounts {
  let visible = 0;
  for (const id of ids) if (selected.has(id)) visible += 1;
  const header: HeaderState = visible === 0 ? "none" : visible === ids.length ? "all" : "some";
  return { visible, hidden: selected.size - visible, header };
}
