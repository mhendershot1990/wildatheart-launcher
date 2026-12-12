import { useState } from "react";
import { useSetProjectFields } from "@/api/mutations";
import { useProject } from "@/api/queries";
import type { MissingVariable } from "@/api/types";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select } from "@/components/ui/Field";
import { useProjectId } from "@/state/project";
import { useSession } from "@/state/session";

// A project field the folder rules need ({program}, {program.category}…). It's set on the
// project, which only producers and admins may change; anyone else is told who can.

const EDITORS = new Set(["producer", "admin"]);

function NeedsProducer({ variable }: { variable: MissingVariable }) {
  return (
    <p className="rounded-md bg-warn/10 px-2.5 py-1.5 text-[11px] text-warn">
      The project's folder rules need <b>{variable.label}</b>, which is set on the project. Only a
      producer or admin can fill it in: ask one to set it, then come back to this step.
    </p>
  );
}

function ValueInput({
  variable,
  value,
  onChange,
}: {
  variable: MissingVariable;
  value: string;
  onChange: (v: string) => void;
}) {
  if (!variable.options) {
    return (
      <Input aria-label={variable.label} value={value} onChange={(e) => onChange(e.target.value)} />
    );
  }
  return (
    <Select aria-label={variable.label} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Choose…</option>
      {variable.options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </Select>
  );
}

export function ProjectFieldRow({ variable }: { variable: MissingVariable }) {
  const projectId = useProjectId();
  const project = useProject(projectId).data;
  const role = useSession().info?.user.role ?? "viewer";
  const save = useSetProjectFields(projectId);
  const [value, setValue] = useState("");
  if (!EDITORS.has(role) || !variable.field) return <NeedsProducer variable={variable} />;
  const field = variable.field;
  return (
    <div className="flex items-end gap-2">
      <div className="flex-1">
        <Field
          label={`${variable.label} (project field)`}
          hint="Saved on the project, for every offload."
        >
          <ValueInput variable={variable} value={value} onChange={setValue} />
        </Field>
      </div>
      <Button
        size="sm"
        disabled={!value.trim() || !project || save.isPending}
        onClick={() =>
          project && save.mutate({ fields: { [field]: value.trim() }, version: project.version })
        }
      >
        Save to project
      </Button>
    </div>
  );
}
