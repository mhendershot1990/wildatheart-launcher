import { cx } from "@/lib/cx";

export type Tone = "ok" | "warn" | "err" | "idle";

const CLASSES: Record<Tone, string> = {
  ok: "bg-ok",
  warn: "bg-warn",
  err: "bg-err",
  idle: "bg-idle",
};

export function Dot({ tone }: { tone: Tone }) {
  return <span className={cx("inline-block size-2 rounded-full", CLASSES[tone])} />;
}
