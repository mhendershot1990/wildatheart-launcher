import { Bell, LogOut } from "lucide-react";
import { Dot } from "@/components/ui/StatusPill";
import { useSession } from "@/state/session";
import { ProjectSwitcher } from "./ProjectSwitcher";

export function TitleBar() {
  const { user, serverOnline, signOut } = useSession();
  return (
    <header className="drag flex h-11 shrink-0 items-center gap-3 border-b border-line bg-panel pr-3 pl-20">
      <div className="no-drag flex items-center gap-2">
        <span className="text-[13px] font-semibold tracking-tight">Wild at Heart</span>
        <span className="text-faint">/</span>
        <ProjectSwitcher />
      </div>
      <div className="no-drag ml-auto flex items-center gap-4 text-xs text-muted">
        <span className="flex items-center gap-1.5" title="https://wah-db.local">
          <Dot tone={serverOnline ? "ok" : "err"} />
          wah-db.local
        </span>
        <button type="button" className="hover:text-fg" aria-label="Notifications">
          <Bell size={15} />
        </button>
        {user && (
          <span className="flex items-center gap-2">
            <span className="flex size-6 items-center justify-center rounded-full bg-raised text-[11px] font-semibold text-fg">
              {user.display_name
                .split(" ")
                .map((p) => p[0])
                .join("")}
            </span>
            <span className="text-fg">{user.display_name}</span>
            <span className="rounded bg-raised px-1.5 py-0.5 text-[10px] uppercase">
              {user.role}
            </span>
            <button type="button" onClick={signOut} className="hover:text-fg" aria-label="Sign out">
              <LogOut size={14} />
            </button>
          </span>
        )}
      </div>
    </header>
  );
}
