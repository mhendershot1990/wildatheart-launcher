import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { CopyTo } from "./CopyTo";
import { FilesTable } from "./FilesTable";
import { OffloadDetails } from "./OffloadDetails";
import { Pick, uuidOptions } from "./Pick";
import { Problems } from "./Problems";
import { TagLines } from "./TagLines";
import type { Wizard } from "./useWizard";

// Everything there is to choose, on one page: the roll, what goes where, and the copy.

/** One dropdown per picked workflow, and one to pick another. */
function WorkflowPick({ w }: { w: Wizard }) {
  const { form, set, setup } = w;
  if (setup.workflows.length === 0) return null;
  const picked = form.workflows;
  const slots = picked.length < setup.workflows.length ? [...picked, ""] : picked;
  return (
    <section className="flex flex-col gap-1.5">
      <h3 className="text-xs font-medium text-muted">
        Workflow (optional, fills in the list below)
      </h3>
      <div className="grid grid-cols-3 gap-3">
        {slots.map((uuid, i) => (
          <Pick
            key={i}
            label={i === 0 ? "Workflow" : `Workflow (${i + 1})`}
            empty={i === 0 ? "None" : uuid ? "Remove" : "Also run…"}
            value={uuid}
            options={uuidOptions(
              setup.workflows.filter((f) => f.uuid === uuid || !picked.includes(f.uuid)),
              (f) => f.label,
            )}
            onChange={(next) =>
              set({
                workflows: [...picked.slice(0, i), next, ...picked.slice(i + 1)].filter(Boolean),
              })
            }
          />
        ))}
      </div>
    </section>
  );
}

function ShowFiles({ w }: { w: Wizard }) {
  const [open, setOpen] = useState(false);
  const Arrow = open ? ChevronDown : ChevronRight;
  return (
    <section className="flex flex-col gap-2">
      <button
        type="button"
        aria-expanded={open}
        className="flex items-center gap-1 self-start text-xs text-muted hover:text-fg"
        onClick={() => setOpen(!open)}
      >
        <Arrow size={13} /> {open ? "Hide files" : "Show files"} (to change or skip some)
      </button>
      {open && <FilesTable w={w} />}
    </section>
  );
}

function Waiting({ w }: { w: Wizard }) {
  const { scan, busy } = w.flow.state;
  const text =
    busy === "scanning"
      ? "Reading the list of files…"
      : scan && !w.preview && w.checking && "Working out what goes where…";
  return text ? <p className="animate-pulse text-xs text-muted">{text}</p> : null;
}

export function SetupStep({ w }: { w: Wizard }) {
  return (
    <div className="flex flex-col gap-4">
      {!w.rest && <OffloadDetails w={w} />}
      <WorkflowPick w={w} />
      <Waiting w={w} />
      <TagLines w={w} />
      {w.registersNext && (
        <p className="text-[11px] text-faint">
          This source has too many files to check right away. Press Continue to send the list to the
          server; then you choose what goes where.
        </p>
      )}
      <Problems w={w} skipForm />
      {w.flow.state.scan && <CopyTo w={w} />}
      {w.items.length > 0 && <ShowFiles w={w} />}
    </div>
  );
}
