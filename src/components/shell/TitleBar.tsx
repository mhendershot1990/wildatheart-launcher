import { LogOut } from "lucide-react";
import type { EventStreamState } from "../../../shared/bridge";
import { useHealth, useSettings } from "@/api/queries";
import { ResolveIndicator } from "@/components/resolve/ResolveIndicator";
import { Dot } from "@/components/ui/StatusPill";
import type { Tone } from "@/lib/status";
import { useSession } from "@/state/session";
import { ProjectSwitcher } from "./ProjectSwitcher";

function ServerStatus({ live }: { live: EventStreamState }) {
  const health = useHealth();
  const settings = useSettings();
  const host = settings.data ? new URL(settings.data.serverUrl).host : "";
  let tone: Tone = "idle";
  let title = "Checking server…";
  if (health.isError) [tone, title] = ["err", "Server unreachable"];
  else if (health.data && !health.data.db_ok) [tone, title] = ["err", "Server database error"];
  else if (health.data && live !== "open") [tone, title] = ["warn", "Live updates reconnecting"];
  else if (health.data) [tone, title] = ["ok", `Connected · server ${health.data.version}`];
  return (
    <span className="flex items-center gap-1.5" title={title}>
      <Dot tone={tone} />
      {host}
    </span>
  );
}

function initials(name: string): string {
  return name
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2);
}

export function TitleBar({ live }: { live: EventStreamState }) {
  const { info, signOut } = useSession();
  return (
    <header className="drag flex h-11 shrink-0 items-center gap-3 border-b border-line bg-panel pr-3 pl-20">
      <div className="no-drag flex items-center gap-2">
        <span className="text-[13px] font-semibold tracking-tight">Wild at Heart</span>
        <span className="text-faint">/</span>
        <ProjectSwitcher />
      </div>
      <div className="no-drag ml-auto flex items-center gap-4 text-xs text-muted">
        <ResolveIndicator />
        <ServerStatus live={live} />
        {info && (
          <span className="flex items-center gap-2">
            <span className="flex size-6 items-center justify-center rounded-full bg-raised text-[11px] font-semibold text-fg">
              {initials(info.user.display_name)}
            </span>
            <span className="text-fg">{info.user.display_name}</span>
            <span className="rounded bg-raised px-1.5 py-0.5 text-[10px] uppercase">
              {info.user.role}
            </span>
            <button
              type="button"
              onClick={() => void signOut()}
              className="hover:text-fg"
              aria-label="Sign out"
            >
              <LogOut size={14} />
            </button>
          </span>
        )}
      </div>
    </header>
  );
}
