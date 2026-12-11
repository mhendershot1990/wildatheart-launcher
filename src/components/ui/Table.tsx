import type { MouseEvent, ReactNode, TdHTMLAttributes, ThHTMLAttributes } from "react";
import { cx } from "@/lib/cx";

export function Table({ children }: { children: ReactNode }) {
  return <table className="w-full border-collapse text-left text-[12.5px]">{children}</table>;
}

export function Th({ className, ...rest }: ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th
      className={cx(
        "sticky top-0 z-10 border-b border-line bg-panel px-3 py-2 text-[11px] font-medium uppercase tracking-wider text-faint",
        className,
      )}
      {...rest}
    />
  );
}

export function Td({ className, ...rest }: TdHTMLAttributes<HTMLTableCellElement>) {
  return <td className={cx("border-b border-line/60 px-3 py-2", className)} {...rest} />;
}

export function Tr({
  selected,
  onClick,
  onDoubleClick,
  children,
}: {
  selected?: boolean;
  onClick?: (e: MouseEvent) => void;
  onDoubleClick?: () => void;
  children: ReactNode;
}) {
  return (
    <tr
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      aria-selected={selected}
      className={cx(
        // select-none: shift-click selects rows, not the text between them.
        onClick && "cursor-default select-none",
        selected ? "bg-accent/10" : "hover:bg-hover/60",
      )}
    >
      {children}
    </tr>
  );
}
