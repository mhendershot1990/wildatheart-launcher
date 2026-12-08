import { cx } from "@/lib/cx";
import { labelFor, toneFor, type Tone } from "@/lib/status";

const TONE_CLASSES: Record<Tone, string> = {
  ok: "bg-ok/12 text-ok",
  warn: "bg-warn/12 text-warn",
  err: "bg-err/12 text-err",
  info: "bg-info/12 text-info",
  idle: "bg-idle/15 text-muted",
  accent: "bg-accent/15 text-accent",
};

const DOT_CLASSES: Record<Tone, string> = {
  ok: "bg-ok",
  warn: "bg-warn",
  err: "bg-err",
  info: "bg-info",
  idle: "bg-idle",
  accent: "bg-accent",
};

export function StatusPill({ status, label }: { status: string; label?: string }) {
  const tone = toneFor(status);
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap",
        TONE_CLASSES[tone],
      )}
    >
      <span className={cx("size-1.5 rounded-full", DOT_CLASSES[tone])} />
      {label ?? labelFor(status)}
    </span>
  );
}

export function Dot({ tone, pulse }: { tone: Tone; pulse?: boolean }) {
  return (
    <span
      className={cx(
        "inline-block size-2 rounded-full",
        DOT_CLASSES[tone],
        pulse && "animate-pulse",
      )}
    />
  );
}
