import { FilesTable } from "./FilesTable";
import { OffloadDetails } from "./OffloadDetails";
import { Places } from "./Places";
import { Problems } from "./Problems";
import type { Wizard } from "./useWizard";

// What the files are and where they go: by hand, with workflows, or both.

function WorkflowPick({ w }: { w: Wizard }) {
  const { form, set, setup } = w;
  if (setup.workflows.length === 0) return null;
  const toggle = (uuid: string) =>
    set({
      workflows: form.workflows.includes(uuid)
        ? form.workflows.filter((u) => u !== uuid)
        : [...form.workflows, uuid],
    });
  return (
    <section className="flex flex-col gap-1.5">
      <h3 className="text-xs font-medium text-muted">Workflows (optional)</h3>
      <div className="flex flex-wrap gap-2">
        {setup.workflows.map((workflow) => (
          <label
            key={workflow.uuid}
            className="flex items-center gap-2 rounded-md border border-line px-2.5 py-1.5 text-xs"
          >
            <input
              type="checkbox"
              className="accent-accent"
              checked={form.workflows.includes(workflow.uuid)}
              onChange={() => toggle(workflow.uuid)}
            />
            {workflow.label}
          </label>
        ))}
      </div>
      <p className="text-[11px] text-faint">
        Each one is its own copy job and takes the files it is set up for.
      </p>
    </section>
  );
}

export function FilesStep({ w }: { w: Wizard }) {
  return (
    <div className="flex flex-col gap-4">
      {!w.rest && <OffloadDetails w={w} />}
      <WorkflowPick w={w} />
      {w.items.length > 0 && <FilesTable w={w} />}
      {w.registersNext && (
        <p className="text-[11px] text-faint">
          This source has too many files to check right away. Pick the destinations next; the plan
          is shown after that, and you can come back here to change it.
        </p>
      )}
      <Places w={w} />
      <Problems w={w} />
    </div>
  );
}
