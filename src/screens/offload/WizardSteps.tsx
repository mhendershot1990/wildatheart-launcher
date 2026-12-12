import { Check, FolderPlus } from "lucide-react";
import { bridge } from "@/api/client";
import type { Project } from "@/api/types";
import { Button } from "@/components/ui/Button";
import { cx } from "@/lib/cx";
import { formatBytes } from "@/lib/format";
import type { DestinationChoice, WizardForm } from "./registration";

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

interface DestinationsProps {
  form: WizardForm;
  set: (f: Partial<WizardForm>) => void;
  project: Project;
  choices: DestinationChoice[];
  /** Why the NAS isn't offered, when it isn't. */
  nasHint: string | null;
  /** Big sources: the file list is registered when leaving this step, before the plan. */
  registersNext: boolean;
}

function ChoiceRow({
  choice,
  checked,
  toggle,
}: {
  choice: DestinationChoice;
  checked: boolean;
  toggle: () => void;
}) {
  return (
    <label className="flex items-start gap-3 rounded-md border border-line p-3">
      <input type="checkbox" className="mt-0.5 accent-accent" checked={checked} onChange={toggle} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 text-[13px] font-medium">
          {choice.label}
          <span className="text-[11px] font-normal text-faint">
            {choice.kind === "nas" ? "NAS" : "Shuttle"}
            {choice.freeBytes !== undefined && ` · ${formatBytes(choice.freeBytes)} free`}
          </span>
        </div>
        <div className="truncate font-mono text-[11px] text-muted">{choice.root}/…</div>
      </div>
    </label>
  );
}

export function DestinationsStep(props: DestinationsProps) {
  const { form, set, project, choices, nasHint } = props;
  const toggle = (key: string) =>
    set({
      destinations: form.destinations.includes(key)
        ? form.destinations.filter((d) => d !== key)
        : [...form.destinations, key],
    });
  const addFolder = async () => {
    const folder = await bridge().shell.chooseFolder();
    if (folder && !form.folders.includes(folder)) {
      set({ folders: [...form.folders, folder], destinations: [...form.destinations, folder] });
    }
  };
  return (
    <div className="flex flex-col gap-2">
      {nasHint && <p className="text-[11px] text-warn">{nasHint}</p>}
      {choices.length === 0 && (
        <p className="text-xs text-muted">No NAS or shuttle drives are mounted.</p>
      )}
      {choices.map((c) => (
        <ChoiceRow
          key={c.key}
          choice={c}
          checked={form.destinations.includes(c.key)}
          toggle={() => toggle(c.key)}
        />
      ))}
      <div>
        <Button
          size="sm"
          variant="ghost"
          icon={<FolderPlus size={13} />}
          onClick={() => void addFolder()}
        >
          Add a folder…
        </Button>
      </div>
      <p
        className={cx(
          "text-[11px]",
          form.destinations.length < project.required_copies ? "text-warn" : "text-faint",
        )}
      >
        This project needs {project.required_copies} verified copies before the card is safe to
        format. The server returns the final destination paths when the offload is registered.
      </p>
      {props.registersNext && (
        <p className="text-[11px] text-faint">
          This source has too many files to preview directly, so its file list is registered with
          the server first (nothing is copied yet); then you review the plan.
        </p>
      )}
    </div>
  );
}
