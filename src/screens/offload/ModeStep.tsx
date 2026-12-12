import { FolderTree, Clapperboard } from "lucide-react";
import type { ReactNode } from "react";
import type { OffloadLayout, Project } from "@/api/types";
import { Field, Input } from "@/components/ui/Field";
import { cx } from "@/lib/cx";
import { folderProblem, normalFolder, type WizardForm } from "./registration";

// Step 1: how the source is copied. Asked first, before anything is scanned or named.

const MODES: Array<{ layout: OffloadLayout; title: string; text: string; icon: ReactNode }> = [
  {
    layout: "as_is",
    title: "As-is",
    text: "Keeps the source's own folder structure, under the project folder. For drives that are already organised.",
    icon: <FolderTree size={18} />,
  },
  {
    layout: "rules",
    title: "Camera card",
    text: "Sorts the files into the project's folders by its copy rules (camera, day, roll…).",
    icon: <Clapperboard size={18} />,
  },
];

interface ModeStepProps {
  form: WizardForm;
  set: (f: Partial<WizardForm>) => void;
  project: Project;
}

function ModeCard({
  mode,
  checked,
  pick,
}: {
  mode: (typeof MODES)[number];
  checked: boolean;
  pick: () => void;
}) {
  return (
    <label
      className={cx(
        "flex cursor-pointer items-start gap-3 rounded-md border p-3",
        checked ? "border-accent bg-accent/5" : "border-line",
      )}
    >
      <input
        type="radio"
        name="layout"
        className="mt-1 accent-accent"
        checked={checked}
        onChange={pick}
      />
      <span className="mt-0.5 text-muted">{mode.icon}</span>
      <span className="flex flex-col gap-0.5">
        <span className="text-[13px] font-medium">{mode.title}</span>
        <span className="text-[11px] text-muted">{mode.text}</span>
      </span>
    </label>
  );
}

export function ModeStep({ form, set, project }: ModeStepProps) {
  const folder = normalFolder(form.asIsFolder);
  const problem = folderProblem(form.asIsFolder);
  return (
    <div className="flex flex-col gap-3">
      {MODES.map((m) => (
        <ModeCard
          key={m.layout}
          mode={m}
          checked={form.layout === m.layout}
          pick={() => set({ layout: m.layout })}
        />
      ))}
      {form.layout === "as_is" && (
        <Field
          label="Folder in the project (optional)"
          hint={
            problem ?? (
              <>
                Files land at{" "}
                <span className="font-mono">
                  {project.root_path}/{folder ? `${folder}/` : ""}
                </span>
                &lt;same paths as on the source&gt;. The server names the roll.
              </>
            )
          }
        >
          <Input
            className="font-mono"
            placeholder="(the project folder itself)"
            value={form.asIsFolder}
            onChange={(e) => set({ asIsFolder: e.target.value })}
          />
        </Field>
      )}
      <p className="text-[11px] text-faint">
        Either way every file is registered with the server. Next, the source is scanned.
      </p>
    </div>
  );
}
