import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { Link, Outlet, useLocation } from "react-router";
import { bridge } from "@/api/client";
import { useCopydLive } from "@/api/copyd";
import { useLiveEvents } from "@/api/live";
import { useHealth } from "@/api/queries";
import { useThisMac } from "@/api/thisMac";
import { EmptyState } from "@/components/ui/Panel";
import { ScreenErrorBoundary } from "@/components/ui/ScreenErrorBoundary";
import { isOlder } from "@/lib/version";
import { useSession } from "@/state/session";
import { Sidebar } from "./Sidebar";
import { TitleBar } from "./TitleBar";

/** The server refuses old clients (min_client_version in /health, dev-docs/04 §Versioning). */
function useUpdateRequired(): string | null {
  const health = useHealth();
  const version = useQuery({ queryKey: ["app-version"], queryFn: () => bridge().getVersion() });
  const minimum = health.data?.min_client_version;
  if (!minimum || !version.data) return null;
  return isOlder(version.data, minimum) ? minimum : null;
}

function NoFoldersNotice() {
  const mac = useThisMac().data;
  if (!mac || mac.mounts.length > 0) return null;
  return (
    <p role="note" className="bg-warn/10 px-6 py-2 text-xs text-warn">
      This Mac has no folders set, so it can&apos;t copy to the NAS yet.{" "}
      <Link to="/settings?tab=mac" className="underline">
        Set them
      </Link>
    </p>
  );
}

export function AppShell() {
  const { status, expire } = useSession();
  const live = useLiveEvents(status === "signed-in", expire);
  useCopydLive();
  const minimum = useUpdateRequired();
  const { pathname } = useLocation();
  return (
    <div className="flex h-full flex-col">
      <TitleBar live={live} />
      {minimum ? (
        <EmptyState
          icon={<Download size={28} />}
          title="Update required"
          body={`The server needs launcher ${minimum} or newer. Install the latest release to continue.`}
        />
      ) : (
        <div className="flex min-h-0 flex-1">
          <Sidebar />
          <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
            <NoFoldersNotice />
            <ScreenErrorBoundary key={pathname}>
              <Outlet />
            </ScreenErrorBoundary>
          </main>
        </div>
      )}
    </div>
  );
}
