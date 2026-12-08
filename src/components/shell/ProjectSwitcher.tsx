import { useState } from "react";
import { Check, ChevronDown, LayoutGrid } from "lucide-react";
import { useNavigate } from "react-router";
import { projects } from "@/mock/projects";
import { useCurrentProject } from "@/state/project";
import { cx } from "@/lib/cx";

export function ProjectSwitcher() {
  const current = useCurrentProject();
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const go = (path: string) => {
    setOpen(false);
    navigate(path);
  };
  const active = projects.filter((p) => p.status === "active");

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-1.5 rounded-md px-2 py-1 text-[13px] hover:bg-hover"
      >
        {current ? (
          <>
            <span className="font-mono text-xs text-muted">{current.code}</span>
            <span className="font-medium">{current.name}</span>
          </>
        ) : (
          <span className="text-muted">Select project</span>
        )}
        <ChevronDown size={14} className="text-muted" />
      </button>
      {open && (
        <div className="absolute top-full left-0 z-40 mt-1 w-80 rounded-lg border border-line-strong bg-raised p-1 shadow-2xl">
          {active.map((p) => (
            <button
              key={p.uuid}
              type="button"
              onClick={() => go(`/p/${p.uuid}/media`)}
              className={cx(
                "flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left hover:bg-hover",
                p.uuid === current?.uuid && "bg-hover",
              )}
            >
              <span className="w-28 font-mono text-[11px] text-muted">{p.code}</span>
              <span className="flex-1 truncate">{p.name}</span>
              {p.uuid === current?.uuid && <Check size={14} className="text-accent" />}
            </button>
          ))}
          <div className="my-1 border-t border-line" />
          <button
            type="button"
            onClick={() => go("/projects")}
            className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-muted hover:bg-hover hover:text-fg"
          >
            <LayoutGrid size={14} /> All projects…
          </button>
        </div>
      )}
    </div>
  );
}
