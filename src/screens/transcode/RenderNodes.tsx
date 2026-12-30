import { Cpu } from "lucide-react";
import { useWorkstations } from "@/api/resolveQueries";
import { Panel, PanelHeader } from "@/components/ui/Panel";
import { QueryState } from "@/components/ui/QueryState";
import { formatTime } from "@/lib/format";
import { useSession } from "@/state/session";

/** The Macs that can run Resolve jobs. Only admins can list them. */
export function RenderNodes() {
  const isAdmin = useSession().info?.user.role === "admin";
  const stations = useWorkstations(isAdmin);
  if (!isAdmin) return null;
  return (
    <Panel>
      <PanelHeader title="Macs that run Resolve jobs" />
      <QueryState
        query={stations}
        isEmpty={(rows) => !rows.some((w) => w.is_render_node)}
        empty={{
          icon: <Cpu size={24} />,
          title: "No Macs yet",
          body: "Turn on “Can run Resolve jobs” in Settings → This Mac, on the Mac that should run them.",
        }}
      >
        {(rows) => (
          <div className="grid grid-cols-3 gap-3 p-4">
            {rows
              .filter((w) => w.is_render_node)
              .map((w) => (
                <div
                  key={w.uuid}
                  className="flex items-center gap-3 rounded-md border border-line px-3 py-2.5"
                >
                  <Cpu size={16} className="text-muted" />
                  <div className="min-w-0 flex-1">
                    <div className="font-mono text-xs font-medium">{w.display_name}</div>
                    <div className="text-[11px] text-faint">
                      {w.last_seen_at ? `Seen ${formatTime(w.last_seen_at)}` : "Never seen"}
                    </div>
                  </div>
                </div>
              ))}
          </div>
        )}
      </QueryState>
    </Panel>
  );
}
