import { Check } from "lucide-react";
import { cx } from "@/lib/cx";

export function StepBar({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="mb-5 flex items-center gap-2">
      {steps.map((s, i) => (
        <li key={s} className="flex flex-1 items-center gap-2 text-xs">
          <span
            className={cx(
              "flex size-5 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold",
              i < current
                ? "bg-ok text-bg"
                : i === current
                  ? "bg-accent text-accent-fg"
                  : "bg-raised text-faint",
            )}
          >
            {i < current ? <Check size={11} /> : i + 1}
          </span>
          <span className={i === current ? "text-fg" : "text-muted"}>{s}</span>
          {i < steps.length - 1 && <span className="h-px flex-1 bg-line" />}
        </li>
      ))}
    </ol>
  );
}
