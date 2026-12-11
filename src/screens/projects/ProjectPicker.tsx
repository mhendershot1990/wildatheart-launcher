import { useState } from "react";
import { useNavigate } from "react-router";
import { FolderOpen, Plus } from "lucide-react";
import { useProject, useProjects } from "@/api/queries";
import type { Project, ProjectDetail } from "@/api/types";
import { Button } from "@/components/ui/Button";
import { Search } from "@/components/ui/Field";
import { PageHeader } from "@/components/ui/Panel";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { QueryState } from "@/components/ui/QueryState";
import { Segmented } from "@/components/ui/Tabs";
import { formatFps } from "@/lib/format";
import { useSession } from "@/state/session";
import { NewProjectModal } from "./NewProjectModal";

function securedStats(detail: ProjectDetail | undefined) {
  const total = detail?.rolls_total ?? 0;
  const secured = detail?.rolls_by_status.secured ?? 0;
  return { total, secured, pct: total ? Math.round((secured / total) * 100) : 0 };
}

function SecuredBar({ project }: { project: Project }) {
  const { total, secured, pct } = securedStats(useProject(project.uuid).data);
  return (
    <div>
      <div className="mb-1 flex justify-between text-[11px] text-muted">
        <span>
          {secured}/{total} rolls secured ({project.required_copies} copies)
        </span>
        <span className="tabular-nums">{total ? `${pct}%` : "—"}</span>
      </div>
      <ProgressBar value={pct / 100} tone={total > 0 && pct === 100 ? "bg-ok" : "bg-accent"} />
    </div>
  );
}

function ProjectCard({ project, onOpen }: { project: Project; onOpen: () => void }) {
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
        <span className="ml-auto text-[11px] text-faint">{formatFps(project.default_fps)} fps</span>
      </div>
      <div>
        <div className="text-[15px] font-semibold group-hover:text-accent">{project.name}</div>
        <div className="text-xs text-muted">{project.client ?? "—"}</div>
      </div>
      <SecuredBar project={project} />
      <div className="flex items-center gap-1.5 truncate font-mono text-[11px] text-faint">
        <FolderOpen size={12} /> {project.root_path}
      </div>
    </button>
  );
}

type Filter = "active" | "archived" | "all";
const FILTERS = [
  { id: "active", label: "Active" },
  { id: "archived", label: "Archived" },
  { id: "all", label: "All" },
] as const;

function matches(p: Project, filter: Filter, q: string): boolean {
  if (filter !== "all" && p.status !== filter) return false;
  return [p.name, p.code, p.client ?? ""].some((v) => v.toLowerCase().includes(q));
}

export function ProjectPicker() {
  const navigate = useNavigate();
  const projects = useProjects();
  const { info } = useSession();
  const [filter, setFilter] = useState<Filter>("active");
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const canCreate = info?.user.role === "producer" || info?.user.role === "admin";

  return (
    <div className="flex-1 overflow-auto">
      <PageHeader
        title="Projects"
        subtitle="Pick a production to browse media, offload cards and run transcodes."
        actions={
          <>
            <Search value={query} onChange={setQuery} placeholder="Search projects…" />
            <Segmented tabs={FILTERS} value={filter} onChange={setFilter} />
            {canCreate && (
              <Button variant="primary" icon={<Plus size={14} />} onClick={() => setCreating(true)}>
                New project
              </Button>
            )}
          </>
        }
      />
      <QueryState
        query={projects}
        isEmpty={(rows) => rows.length === 0}
        empty={{
          icon: <FolderOpen size={28} />,
          title: "No projects yet",
          body: "A producer creates projects here or in the server admin UI.",
        }}
      >
        {(rows) => (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-4 px-6 pb-6">
            {rows
              .filter((p) => matches(p, filter, query.toLowerCase()))
              .map((p) => (
                <ProjectCard
                  key={p.uuid}
                  project={p}
                  onOpen={() => navigate(`/p/${p.uuid}/media`)}
                />
              ))}
          </div>
        )}
      </QueryState>
      {creating && <NewProjectModal onClose={() => setCreating(false)} />}
    </div>
  );
}
