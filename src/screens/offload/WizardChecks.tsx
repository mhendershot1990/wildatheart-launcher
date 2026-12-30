import { Button } from "@/components/ui/Button";
import type { CommitOut } from "../../../shared/copyd";
import { excludeExisting } from "./existing";
import { ExistingFiles } from "./ExistingFiles";
import { excludePaths } from "./planItems";
import { MAX_PATHS } from "./registration";
import type { StepId } from "./stepFlow";
import type { Wizard } from "./useWizard";

// The wizard's two safety checks: a source that only wraps one folder (after the scan), and
// planned files already at a destination (after registering, before the copy starts).

function NestedText({
  outer,
  inner,
  sameName,
}: Record<"outer" | "inner", string> & { sameName: boolean }) {
  if (!sameName)
    return (
      <p>
        This folder only holds one folder, <span className="font-mono">{inner}</span>. If that's the
        card, use it instead.
      </p>
    );
  return (
    <p>
      <span className="font-mono">{outer}</span> holds nothing but a folder also called{" "}
      <span className="font-mono">{inner}</span>. Copied like this, every file lands one folder
      deeper (
      <span className="font-mono">
        …/{outer}/{inner}/…
      </span>
      ).
    </p>
  );
}

/** `…/C004R25P` holding only `C004R25P/`: a warning; any other single folder: a softer hint. */
export function NestedNotice({ w }: { w: Wizard }) {
  const { scan, busy } = w.flow.state;
  const nested = scan?.nested;
  if (!nested || w.rest || w.form.keepOuter) return null;
  const outer = scan.source.slice(scan.source.lastIndexOf("/") + 1);
  return (
    <div
      role={nested.sameName ? "alert" : "note"}
      className={
        nested.sameName
          ? "mb-4 rounded-md bg-warn/10 px-3 py-2 text-xs text-warn"
          : "mb-4 rounded-md bg-raised px-3 py-2 text-xs text-muted"
      }
    >
      <NestedText outer={outer} inner={nested.inner} sameName={nested.sameName} />
      <div className="mt-2 flex gap-2">
        <Button
          size="sm"
          variant={nested.sameName ? "primary" : "secondary"}
          onClick={() => void w.copyInner()}
          disabled={Boolean(busy)}
        >
          Use the inner folder instead
        </Button>
        <Button size="sm" variant="ghost" onClick={() => w.set({ keepOuter: true })}>
          Keep as is
        </Button>
      </div>
    </div>
  );
}

/** The existing-files decision: skip them, confirm the overwrite, or don't copy. */
export function useExistingDecision(w: Wizard, setStep: (s: StepId) => void) {
  const { flow } = w;
  const check = flow.state.check;
  const withExisting = check ? excludeExisting(w.items, w.form.skipped, check) : w.form.skipped;
  const tooMany = excludePaths(w.items, withExisting).length > MAX_PATHS;
  const excludeBlock = check?.truncated
    ? "Too many files are already there to exclude one by one: cancel, then skip whole folders under Show files."
    : tooMany
      ? `That would be more than ${MAX_PATHS} separate skips: cancel, then skip whole folders under Show files.`
      : null;
  const exclude = async () => {
    w.set({ skipped: withExisting });
    const reg = w.registration(withExisting);
    if (reg && (await flow.withdraw()) && (await flow.run(reg))) setStep("copy");
  };
  const overwrite = async () => {
    if (await flow.overwrite()) setStep("copy");
  };
  /** Withdraw the registration; a big source sends its files again from Set up. */
  const cancel = async () => {
    if ((await flow.withdraw()) && w.big) setStep("setup");
  };
  return { check, excludeBlock, exclude, overwrite, cancel };
}

export type ExistingDecision = ReturnType<typeof useExistingDecision>;

export function ExistingBody({ d, busy }: { d: ExistingDecision; busy: boolean }) {
  if (!d.check) return null;
  return (
    <ExistingFiles
      check={d.check}
      busy={busy}
      excludeBlock={d.excludeBlock}
      onExclude={() => void d.exclude()}
      onOverwrite={() => void d.overwrite()}
    />
  );
}

const labels = (commit: CommitOut) =>
  new Set(commit.offload.jobs.flatMap((job) => job.destinations.map((d) => d.label)));

/** "Checking 1,234 planned files on 2 destinations…" while the main process looks. */
export function CheckingNotice({ w }: { w: Wizard }) {
  const { busy, commit } = w.flow.state;
  if (busy !== "checking") return null;
  const planned = commit?.files_by_plan_state.planned ?? 0;
  const where = commit ? labels(commit).size : 0;
  return (
    <p className="mb-3 animate-pulse text-xs text-muted">
      Checking {planned.toLocaleString()} planned files on {where} destination
      {where === 1 ? "" : "s"} for files that are already there…
    </p>
  );
}
