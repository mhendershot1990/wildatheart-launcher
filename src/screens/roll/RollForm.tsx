import { useState } from "react";
import { FolderOpen } from "lucide-react";
import { bridge, errorMessage } from "@/api/client";
import { useCatalogAssets, useStartRoll } from "@/api/rolls";
import { Button } from "@/components/ui/Button";
import { Field, Hint, Input, Select } from "@/components/ui/Field";
import { Panel } from "@/components/ui/Panel";
import { STUDIO } from "../../../shared/studio";

const LABELS = {
  day: "Day",
  session: "Session (optional)",
  camera: "Camera (optional)",
  roll: "Roll",
};
type FieldName = keyof typeof LABELS;
const NAMES = Object.keys(LABELS) as FieldName[];

const folderName = (path: string) => path.split("/").filter(Boolean).at(-1) ?? "";

/** What the person picks and types for one roll. */
function useRollForm() {
  const [source, setSource] = useState("");
  const [home, setHome] = useState("");
  const [fields, setFields] = useState({ day: "01", session: "", camera: "", roll: "" });
  return {
    source,
    home,
    fields,
    setHome,
    setField: (name: FieldName, value: string) => setFields({ ...fields, [name]: value }),
    chooseFolder: async () => {
      const folder = await bridge().shell.chooseFolder();
      if (!folder) return;
      setSource(folder);
      setFields({ ...fields, roll: folderName(folder) });
    },
    ready: Boolean(source && home && fields.day && fields.roll),
  };
}

function ProjectSelect({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const projects = useCatalogAssets(STUDIO.offloadInto);
  const problem = projects.error && errorMessage(projects.error);
  const note = projects.data?.length === 0 ? "The server has no projects yet." : null;
  return (
    <Field label="Project" hint={<Hint problem={problem} note={note} />}>
      <Select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Choose a project…</option>
        {projects.data?.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name} ({String(p.fields.code)})
          </option>
        ))}
      </Select>
    </Field>
  );
}

export function RollForm() {
  const form = useRollForm();
  const start = useStartRoll();
  return (
    <Panel className="flex flex-col gap-4 p-4">
      <ProjectSelect value={form.home} onChange={form.setHome} />
      <div className="flex items-center gap-3">
        <Button icon={<FolderOpen size={14} />} onClick={() => void form.chooseFolder()}>
          Choose the roll…
        </Button>
        <span className="truncate font-mono text-xs text-muted">{form.source}</span>
      </div>
      <div className="grid grid-cols-4 gap-3">
        {NAMES.map((name) => (
          <Field key={name} label={LABELS[name]}>
            <Input
              value={form.fields[name]}
              onChange={(e) => form.setField(name, e.target.value.trim())}
            />
          </Field>
        ))}
      </div>
      <div className="flex items-center gap-3">
        <Button
          variant="primary"
          disabled={!form.ready || start.isPending}
          onClick={() =>
            start.mutate({ source: form.source, home: form.home, fields: form.fields })
          }
        >
          {start.isPending ? "Starting…" : "Copy and record"}
        </Button>
        {start.error && <span className="text-xs text-err">{errorMessage(start.error)}</span>}
      </div>
    </Panel>
  );
}
