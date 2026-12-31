import type { ReactNode } from "react";
import { NavLink } from "react-router";
import {
  Clapperboard,
  Film,
  FlaskConical,
  HardDrive,
  ListChecks,
  Settings,
  Sparkles,
  Upload,
} from "lucide-react";
import { cx } from "@/lib/cx";
import { useOffloads } from "@/api/queries";
import { useResolveJobs } from "@/api/resolveQueries";
import { ACTIVE_JOB } from "@/screens/transcode/jobText";
import { useProjectId } from "@/state/project";

function Item({
  to,
  icon,
  label,
  badge,
}: {
  to: string;
  icon: ReactNode;
  label: string;
  badge?: ReactNode;
}) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        cx(
          "flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[13px]",
          isActive ? "bg-accent/12 text-fg" : "text-muted hover:bg-hover hover:text-fg",
        )
      }
    >
      <span className="text-current opacity-80">{icon}</span>
      <span className="flex-1">{label}</span>
      {badge}
    </NavLink>
  );
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <div className="px-2.5 pt-4 pb-1 text-[10.5px] font-semibold uppercase tracking-wider text-faint">
        {label}
      </div>
      {children}
    </div>
  );
}

function Count({ n, tone = "bg-raised text-muted" }: { n: number; tone?: string }) {
  if (n === 0) return null;
  return <span className={cx("rounded px-1.5 text-[11px] tabular-nums", tone)}>{n}</span>;
}

const FINAL_OFFLOAD = ["completed", "canceled"];

function ProjectNav({ projectId }: { projectId: string }) {
  const offloads = useOffloads(projectId);
  const jobs = useResolveJobs(projectId);
  const base = `/p/${projectId}`;
  const activeOffloads =
    offloads.data?.filter((o) => !FINAL_OFFLOAD.includes(o.status)).length ?? 0;
  const activeJobs = jobs.data?.filter((j) => ACTIVE_JOB.has(j.status)).length ?? 0;
  return (
    <>
      <Group label="Browse">
        <Item to={`${base}/media`} icon={<Film size={15} />} label="Raw media" />
        <Item to={`${base}/proxies`} icon={<Clapperboard size={15} />} label="Proxies" />
      </Group>
      <Group label="Offload">
        <Item to={`${base}/volumes`} icon={<HardDrive size={15} />} label="Volumes" />
        <Item
          to={`${base}/offloads`}
          icon={<Upload size={15} />}
          label="Offloads"
          badge={<Count n={activeOffloads} tone="bg-info/15 text-info" />}
        />
      </Group>
      <Group label="Resolve">
        <Item
          to={`${base}/jobs`}
          icon={<Sparkles size={15} />}
          label="Transcode jobs"
          badge={<Count n={activeJobs} tone="bg-accent/15 text-accent" />}
        />
      </Group>
    </>
  );
}

export function Sidebar() {
  const projectId = useProjectId();
  return (
    <nav className="flex w-56 shrink-0 flex-col border-r border-line bg-panel px-2 pb-3">
      {projectId && <ProjectNav projectId={projectId} />}
      <div className="mt-auto flex flex-col gap-0.5 border-t border-line pt-2">
        <Item to="/projects" icon={<ListChecks size={15} />} label="All projects" />
        <Item to="/test-roll" icon={<FlaskConical size={15} />} label="Test roll (new)" />
        <Item to="/settings" icon={<Settings size={15} />} label="Settings" />
      </div>
    </nav>
  );
}
