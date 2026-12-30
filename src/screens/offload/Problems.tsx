import { useState, type ReactNode } from "react";
import type { MissingVariable } from "@/api/types";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Field";
import { Pick } from "./Pick";
import { ProjectFieldRow } from "./ProjectFieldRow";
import type { WizardForm } from "./registration";
import { applyTag } from "./tagging";
import type { Wizard } from "./useWizard";

// What else keeps the plan from being copied, each with its fix next to it. Files without a tag
// or path are fixed on their own line (TagLines).

const SHOWN = 4;
const ALL = "all";

function Paths({ paths }: { paths: string[] }) {
  if (paths.length === 0) return null;
  return (
    <ul className="mt-1 font-mono text-[11px] text-muted">
      {paths.slice(0, SHOWN).map((p) => (
        <li key={p} className="break-all">
          {p}
        </li>
      ))}
      {paths.length > SHOWN && <li>and {paths.length - SHOWN} more</li>}
    </ul>
  );
}

function Problem(props: { text: ReactNode; paths?: string[]; children?: ReactNode }) {
  return (
    <div className="flex items-start gap-4 rounded-md bg-warn/10 px-2.5 py-2 text-xs">
      <div className="min-w-0 flex-1">
        <p className="text-warn">{props.text}</p>
        <Paths paths={props.paths ?? []} />
      </div>
      {props.children && <div className="w-64 shrink-0">{props.children}</div>}
    </div>
  );
}

function TextValue({ label, onSave }: { label: string; onSave: (value: string) => void }) {
  const [value, setValue] = useState("");
  return (
    <div className="flex gap-1.5">
      <Input
        aria-label={label}
        className="h-7 text-xs"
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
      <Button size="sm" disabled={!value.trim()} onClick={() => onSave(value.trim())}>
        Set
      </Button>
    </div>
  );
}

const TAG_KEYS = { camera: "camera_uuid", shoot_day: "shoot_day_uuid", roll: "roll", lang: "lang" };
const FORM_KEYS = { camera: "camera", shoot_day: "day", roll: "roll" };

/** Sets a missing value: on the tagged folders that need it, or on the whole offload. */
function setMissing(w: Wizard, variable: MissingVariable, value: string) {
  const source = variable.source as keyof typeof TAG_KEYS;
  const { form, set, items } = w;
  if (onForm(w, variable)) {
    const key = FORM_KEYS[source as keyof typeof FORM_KEYS];
    return set({ [key]: value } as Partial<WizardForm>);
  }
  const top = () => [...new Set(items.map((item) => item.paths[0].split("/")[0]))];
  const paths = variable.paths.length > 0 ? variable.paths : top();
  set({ tags: applyTag(form.tags, paths, { [TAG_KEYS[source]]: value }) });
}

function Missing({ w, variable }: { w: Wizard; variable: MissingVariable }) {
  if (variable.source === "project_field") return <ProjectFieldRow variable={variable} />;
  const text = `The path needs: ${variable.label}.`;
  if (!(variable.source in TAG_KEYS)) {
    return (
      <Problem
        text={`${text} It can't be set here: a producer sets it on the server.`}
        paths={variable.paths}
      />
    );
  }
  const save = (value: string) => value && setMissing(w, variable, value);
  return (
    <Problem text={text} paths={variable.paths}>
      {variable.options ? (
        <Pick
          label={`Missing ${variable.label}`}
          empty="Choose…"
          value=""
          options={variable.options}
          onChange={save}
        />
      ) : (
        <TextValue label={`Missing ${variable.label}`} onSave={save} />
      )}
    </Problem>
  );
}

/** Whether a missing value is one of the boxes at the top of the window. */
export const onForm = (w: Wizard, variable: MissingVariable) =>
  !w.rest && variable.paths.length === 0 && variable.source in FORM_KEYS;

export function Problems({ w, skipForm = false }: { w: Wizard; skipForm?: boolean }) {
  const { preview, setup, form, set } = w;
  if (!preview) return null;
  const tag = (paths: string[], details: Parameters<typeof applyTag>[2]) =>
    set({ tags: applyTag(form.tags, paths, details) });
  return (
    <div className="flex flex-col gap-2 empty:hidden">
      {preview.missing_variables
        .filter((v) => !skipForm || !onForm(w, v))
        .map((v) => (
          <Missing key={`${v.name}|${v.paths.join("|")}`} w={w} variable={v} />
        ))}
      {preview.clashes.map((c) => (
        <Problem
          key={c.paths[0]}
          text="Several workflows want these files. Pick the one that takes them, or all of them if they give the same asset type and copy to different places."
          paths={c.paths}
        >
          <Pick
            label="Workflow for these files"
            empty="Choose…"
            value=""
            options={[
              ...c.workflows.map((u) => ({ value: u, label: setup.workflowLabel(u) })),
              { value: ALL, label: c.workflows.length === 2 ? "Both" : "All of them" },
            ]}
            onChange={(v) => v && tag(c.paths, { workflows: v === ALL ? c.workflows : [v] })}
          />
        </Problem>
      ))}
      {preview.conflicts.length > 0 && (
        <Problem
          text="These would land in the same place as another file. Keep their folders, pick another path, or skip them."
          paths={preview.conflicts}
        />
      )}
    </div>
  );
}
