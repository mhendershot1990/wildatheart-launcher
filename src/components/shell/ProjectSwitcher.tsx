import { useState } from "react";
import { Check, ChevronDown, LayoutGrid, Pencil } from "lucide-react";
import type { Project } from "@/api/types";
import { useNavigate } from "react-router";
import { useProjects } from "@/api/queries";
import { cx } from "@/lib/cx";
import { EditProjectModal } from "@/screens/projects/EditProjectModal";
import { useProjectId } from "@/state/project";
import { useSession } from "@/state/session";

const MENU_ITEM =
  "flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-muted hover:bg-hover hover:text-fg";

/** Producers and admins can fix the current project's code, name and fields. */
function useCanEdit(): boolean {
  const role = useSession().info?.user.role;
  return role === "producer" || role === "admin";
}

function CurrentLabel({ current }: { current?: Project }) {
  if (!current) return <span className="text-muted">Select project</span>;
  return (
    <>
      <span className="font-mono text-xs text-muted">{current.code}</span>
      <span className="font-medium">{current.name}</span>
    </>
  );
}

interface MenuProps {
  active: Project[];
  projectId: string | undefined;
  /** Offer "Edit project…" (there is a current project and the user may edit it). */
  canEdit: boolean;
  go: (path: string) => void;
  onEdit: () => void;
}

function Menu({ active, projectId, canEdit, go, onEdit }: MenuProps) {
  return (
    <div className="absolute top-full left-0 z-40 mt-1 w-80 rounded-lg border border-line-strong bg-raised p-1 shadow-2xl">
      {active.map((p) => (
        <button
          key={p.uuid}
          type="button"
          onClick={() => go(`/p/${p.uuid}/media`)}
          className={cx(
            "flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left hover:bg-hover",
            p.uuid === projectId && "bg-hover",
          )}
        >
          <span className="w-28 font-mono text-[11px] text-muted">{p.code}</span>
          <span className="flex-1 truncate">{p.name}</span>
          {p.uuid === projectId && <Check size={14} className="text-accent" />}
        </button>
      ))}
      {active.length > 0 && <div className="my-1 border-t border-line" />}
      {canEdit && (
        <button type="button" onClick={onEdit} className={MENU_ITEM}>
          <Pencil size={14} /> Edit project…
        </button>
      )}
      <button type="button" onClick={() => go("/projects")} className={MENU_ITEM}>
        <LayoutGrid size={14} /> All projects…
      </button>
    </div>
  );
}

export function ProjectSwitcher() {
  const projectId = useProjectId();
  const projects = useProjects();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const canEdit = useCanEdit();
  const navigate = useNavigate();
  const current = projects.data?.find((p) => p.uuid === projectId);
  const active = projects.data?.filter((p) => p.status === "active") ?? [];
  const go = (path: string) => {
    setOpen(false);
    navigate(path);
  };
  const edit = () => {
    setOpen(false);
    setEditing(true);
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-1.5 rounded-md px-2 py-1 text-[13px] hover:bg-hover"
      >
        <CurrentLabel current={current} />
        <ChevronDown size={14} className="text-muted" />
      </button>
      {open && (
        <Menu
          active={active}
          projectId={projectId}
          canEdit={canEdit && current !== undefined}
          go={go}
          onEdit={edit}
        />
      )}
      {editing && current && (
        <EditProjectModal project={current} onClose={() => setEditing(false)} />
      )}
    </div>
  );
}
