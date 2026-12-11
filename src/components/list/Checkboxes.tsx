import { useEffect, useRef, type MouseEvent } from "react";
import type { Selection } from "@/lib/useSelection";

/** Header checkbox: checked when every shown row is selected, indeterminate when some are. */
export function HeaderCheckbox({ selection }: { selection: Selection }) {
  const ref = useRef<HTMLInputElement>(null);
  const { header } = selection;
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = header === "some";
  }, [header]);
  return (
    <input
      ref={ref}
      type="checkbox"
      aria-label="Select all shown"
      aria-checked={header === "some" ? "mixed" : header === "all"}
      checked={header === "all"}
      onChange={() => (header === "all" ? selection.selectNone() : selection.selectAll())}
      className="accent-accent"
    />
  );
}

/**
 * A row's checkbox. It reports the click (with shift/⌘) to `onClick` and stops it there, so the
 * row's own click handler doesn't toggle the row a second time.
 */
export function RowCheckbox({
  label,
  checked,
  onClick,
}: {
  label: string;
  checked: boolean;
  onClick: (e: MouseEvent) => void;
}) {
  return (
    <input
      type="checkbox"
      aria-label={`Select ${label}`}
      checked={checked}
      onChange={() => {}}
      onClick={(e) => {
        e.stopPropagation();
        onClick(e);
      }}
      className="accent-accent"
    />
  );
}
