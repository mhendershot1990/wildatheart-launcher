import { cx } from "@/lib/cx";

export function ProgressBar({
  value,
  tone = "bg-accent",
  className,
}: {
  value: number;
  tone?: string;
  className?: string;
}) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  return (
    <div className={cx("h-1.5 w-full overflow-hidden rounded-full bg-raised", className)}>
      <div
        className={cx("h-full rounded-full transition-all", tone)}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}
