import type { ComponentProps, ReactNode, SelectHTMLAttributes } from "react";
import { cx } from "@/lib/cx";

const CONTROL =
  "h-8 w-full rounded-md border border-line bg-bg px-2.5 text-[13px] text-fg placeholder:text-faint focus:border-accent focus:outline-none";

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-xs font-medium text-muted">{label}</span>
      {children}
      {hint && <span className="text-[11px] text-faint empty:hidden">{hint}</span>}
    </label>
  );
}

/** What's wrong with a field, else a note about it. */
export function Hint({ problem, note }: { problem?: string | null; note?: ReactNode }) {
  return problem ? <span className="text-err">{problem}</span> : note;
}

export function Input({ className, ...rest }: ComponentProps<"input">) {
  return <input className={cx(CONTROL, className)} {...rest} />;
}

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cx(CONTROL, "appearance-none pr-7", className)} {...rest}>
      {children}
    </select>
  );
}
