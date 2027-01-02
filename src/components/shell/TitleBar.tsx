import { LogOut } from "lucide-react";
import { Link, NavLink } from "react-router";
import type { EventStreamState } from "../../../shared/bridge";
import { useHealth } from "@/api/queries";
import { Dot, type Tone } from "@/components/ui/Dot";
import { cx } from "@/lib/cx";
import { useSession } from "@/state/session";

const TABS = [
  { to: "/", label: "Copy" },
  { to: "/settings", label: "Settings" },
];

function ServerStatus({ live }: { live: EventStreamState }) {
  const health = useHealth();
  let [tone, title]: [Tone, string] = ["idle", "Checking server…"];
  if (health.isError) [tone, title] = ["err", "Server unreachable"];
  else if (health.data && !health.data.db_ok) [tone, title] = ["err", "Server database error"];
  else if (health.data && live !== "open") [tone, title] = ["warn", "Reconnecting to the server"];
  else if (health.data) [tone, title] = ["ok", `Connected, server ${health.data.version}`];
  return (
    <span className="flex items-center gap-1.5" title={title}>
      <Dot tone={tone} /> Server
    </span>
  );
}

function Account({ live }: { live: EventStreamState }) {
  const { status, info, signOut } = useSession();
  if (status === "loading") return null;
  if (!info) {
    return (
      <Link to="/sign-in" className="hover:text-fg">
        Sign in
      </Link>
    );
  }
  return (
    <>
      <ServerStatus live={live} />
      <span className="text-fg">{info.user.display_name}</span>
      <button
        type="button"
        onClick={() => void signOut()}
        className="hover:text-fg"
        aria-label="Sign out"
      >
        <LogOut size={14} />
      </button>
    </>
  );
}

export function TitleBar({ live }: { live: EventStreamState }) {
  return (
    <header className="drag flex h-11 shrink-0 items-center gap-4 border-b border-line bg-panel pr-4 pl-20">
      <span className="text-[13px] font-semibold tracking-tight">Relay</span>
      <nav className="no-drag flex gap-1">
        {TABS.map(({ to, label }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              cx(
                "rounded-md px-3 py-1 text-[13px]",
                isActive ? "bg-accent/12 text-fg" : "text-muted hover:bg-hover hover:text-fg",
              )
            }
          >
            {label}
          </NavLink>
        ))}
      </nav>
      <div className="no-drag ml-auto flex items-center gap-4 text-xs text-muted">
        <Account live={live} />
      </div>
    </header>
  );
}
