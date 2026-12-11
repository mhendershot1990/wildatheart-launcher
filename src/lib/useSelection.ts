import { useCallback, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import {
  clickSelection,
  selectionCounts,
  visibleOrder,
  withAll,
  withoutAll,
  type ClickModifiers,
  type HeaderState,
} from "./selection";

export interface SelectionOptions {
  /** Ids of the rows shown, in the order shown (after filtering and sorting). */
  visibleIds: readonly string[];
  /** Controlled selection. Omit both to let the hook hold the selection itself. */
  selected?: ReadonlySet<string>;
  onChange?: (next: Set<string>) => void;
  /** Starting selection when uncontrolled. */
  initial?: Iterable<string>;
}

export interface Selection {
  selected: ReadonlySet<string>;
  /** Selected rows in total, shown or not. */
  count: number;
  /** Selected rows hidden by the current filters (they stay selected). */
  hidden: number;
  header: HeaderState;
  /** Row click: toggles, shift-click selects a range, ⌘-click toggles without clearing. */
  click: (id: string, mods: ClickModifiers) => void;
  /** Selects every shown row (hidden selections are kept). */
  selectAll: () => void;
  /** Deselects every shown row (hidden selections are kept). */
  selectNone: () => void;
  /** ⌘A selects all shown rows, Esc deselects them. Put it on the list's focusable container. */
  onKeyDown: (e: KeyboardEvent) => void;
}

function useSelectedState(opts: SelectionOptions) {
  const [own, setOwn] = useState<ReadonlySet<string>>(() => new Set(opts.initial));
  const selected = opts.selected ?? own;
  // Callbacks read the latest values through refs so they stay stable for memoised rows.
  const latest = useRef({ selected, onChange: opts.onChange });
  const { onChange } = opts;
  useLayoutEffect(() => {
    latest.current = { selected, onChange };
  }, [selected, onChange]);
  const update = useCallback((fn: (prev: ReadonlySet<string>) => Set<string>) => {
    const next = fn(latest.current.selected);
    latest.current.selected = next;
    if (latest.current.onChange) latest.current.onChange(next);
    else setOwn(next);
  }, []);
  return { selected, update };
}

export function useSelection(opts: SelectionOptions): Selection {
  const { selected, update } = useSelectedState(opts);
  const order = useMemo(() => visibleOrder(opts.visibleIds), [opts.visibleIds]);
  const orderRef = useRef(order);
  useLayoutEffect(() => {
    orderRef.current = order;
  }, [order]);
  const anchor = useRef<string | null>(null);

  const click = useCallback(
    (id: string, mods: ClickModifiers) => {
      update((prev) => clickSelection(prev, id, anchor.current, orderRef.current, mods));
      if (!mods.shiftKey) anchor.current = id;
    },
    [update],
  );
  const selectAll = useCallback(() => update((p) => withAll(p, orderRef.current.ids)), [update]);
  const selectNone = useCallback(
    () => update((p) => withoutAll(p, orderRef.current.ids)),
    [update],
  );
  const counts = useMemo(() => selectionCounts(selected, order.ids), [selected, order]);

  const onKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "a") {
        e.preventDefault();
        selectAll();
      } else if (e.key === "Escape" && counts.visible > 0) {
        // Only swallow Esc when it did something, so it still closes a modal otherwise.
        e.stopPropagation();
        selectNone();
      }
    },
    [selectAll, selectNone, counts.visible],
  );

  return {
    selected,
    count: selected.size,
    hidden: counts.hidden,
    header: counts.header,
    click,
    selectAll,
    selectNone,
    onKeyDown,
  };
}
