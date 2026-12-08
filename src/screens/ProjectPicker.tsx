import { useState } from "react";
import { useNavigate } from "react-router";
import { AlertTriangle, FolderOpen, Plus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Field, Input, Search, Select } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { PageHeader } from "@/components/ui/Panel";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { Segmented } from "@/components/ui/Tabs";
import { useNotWired } from "@/components/ui/Toast";
import { projects } from "@/mock/projects";
import type { Project } from "@/types/api";

function ProjectCard({ project, onOpen }: { project: Project; onOpen: () => void }) {
  const { counts } = project;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group flex flex-col gap-3 rounded-lg border border-line bg-panel p-4 text-left transition-colors hover:border-line-strong hover:bg-raised"
    >
      <div className="flex items-center gap-2">
        <span className="font-mono text-[11px] text-muted">{project.code}</span>
        {project.status === "archived" && (
          <span className="rounded bg-raised px-1.5 text-[10px] uppercase text-faint">
            Archived
          </span>
        )}
        {counts.open_issues > 0 && (
          <span className="ml-auto flex items-center gap-1 text-[11px] text-err">
            <AlertTriangle size={12} /> {counts.open_issues} open
          </span>
        )}
      </div>
      <div>
        <div className="text-[15px] font-semibold group-hover:text-accent">{project.name}</div>
        <div className="text-xs text-muted">{project.client}</div>
      </div>
      <div className="grid grid-cols-3 gap-2 text-xs">
        <div>
          <div className="text-faint">Rolls</div>
          <div className="tabular-nums">{counts.rolls}</div>
        </div>
        <div>
          <div className="text-faint">Clips</div>
          <div className="tabular-nums">{counts.clips.toLocaleString()}</div>
        </div>
        <div>
          <div className="text-faint">FPS</div>
          <div className="tabular-nums">{project.default_fps}</div>
        </div>
      </div>
      <div>
        <div className="mb-1 flex justify-between text-[11px] text-muted">
          <span>Secured ({project.required_copies} copies)</span>
          <span className="tabular-nums">{counts.secured_pct}%</span>
        </div>
        <ProgressBar
          value={counts.secured_pct / 100}
          tone={counts.secured_pct === 100 ? "bg-ok" : "bg-accent"}
        />
      </div>
      <div className="flex items-center gap-1.5 truncate font-mono text-[11px] text-faint">
        <FolderOpen size={12} /> {project.root_path}
      </div>
    </button>
  );
}

function NewProjectModal({ onClose }: { onClose: () => void }) {
  const notWired = useNotWired();
  return (
    <Modal
      title="New project"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={notWired("Create project")}>
            Create project
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-4">
        <Field label="Code">
          <Input placeholder="WAH-2026-017" />
        </Field>
        <Field label="Name">
          <Input placeholder="Project name" />
        </Field>
        <Field label="Client">
          <Input placeholder="Client" />
        </Field>
        <Field label="Default FPS">
          <Select defaultValue="23.976">
            {["23.976", "24", "25", "29.97", "50", "59.94"].map((f) => (
              <option key={f}>{f}</option>
            ))}
          </Select>
        </Field>
        <Field label="Required copies" hint="Verified destinations before a card is safe to format">
          <Input type="number" defaultValue={2} min={1} />
        </Field>
        <Field label="Root path (on NAS)">
          <Input placeholder="Projects/WAH-2026-017" />
        </Field>
        <div className="col-span-2">
          <Field label="Destination template" hint="Tokens: {day:02} {camera} {roll}">
            <Input className="font-mono" defaultValue="Footage/D{day:02}/{camera}/{roll}" />
          </Field>
        </div>
      </div>
    </Modal>
  );
}

export function ProjectPicker() {
  const navigate = useNavigate();
  const [filter, setFilter] = useState<"active" | "archived" | "all">("active");
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const q = query.toLowerCase();
  const shown = projects.filter(
    (p) =>
      (filter === "all" || p.status === filter) &&
      (p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        p.client.toLowerCase().includes(q)),
  );

  return (
    <div className="flex-1 overflow-auto">
      <PageHeader
        title="Projects"
        subtitle="Pick a production to browse media, offload cards and run transcodes."
        actions={
          <>
            <Search value={query} onChange={setQuery} placeholder="Search projects…" />
            <Segmented
              tabs={[
                { id: "active", label: "Active" },
                { id: "archived", label: "Archived" },
                { id: "all", label: "All" },
              ]}
              value={filter}
              onChange={setFilter}
            />
            <Button variant="primary" icon={<Plus size={14} />} onClick={() => setCreating(true)}>
              New project
            </Button>
          </>
        }
      />
      <div className="grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-4 px-6 pb-6">
        {shown.map((p) => (
          <ProjectCard key={p.uuid} project={p} onOpen={() => navigate(`/p/${p.uuid}/media`)} />
        ))}
      </div>
      {creating && <NewProjectModal onClose={() => setCreating(false)} />}
    </div>
  );
}
