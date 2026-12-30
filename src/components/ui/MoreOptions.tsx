import { useState, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";

/** Rare options, closed until asked for. `forceOpen` shows them when one needs attention. */
export function MoreOptions({
  forceOpen = false,
  children,
}: {
  forceOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <details
      className="group"
      open={open || forceOpen}
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary className="flex w-fit cursor-pointer list-none items-center gap-1 text-xs text-muted hover:text-fg [&::-webkit-details-marker]:hidden">
        <ChevronRight size={13} className="transition-transform group-open:rotate-90" />
        More options
      </summary>
      <div className="pt-4">{children}</div>
    </details>
  );
}
