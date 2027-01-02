import { Link, Outlet, useLocation } from "react-router";
import { useLiveEvents } from "@/api/live";
import { useThisMac } from "@/api/thisMac";
import { ScreenErrorBoundary } from "@/components/ui/ScreenErrorBoundary";
import { useSession } from "@/state/session";
import { TitleBar } from "./TitleBar";

function NoFoldersNotice() {
  const mac = useThisMac().data;
  if (!mac || mac.mounts.length > 0) return null;
  return (
    <p role="note" className="bg-warn/10 px-6 py-2 text-xs text-warn">
      This Mac has no folders set, so it can&apos;t copy where the server says yet.{" "}
      <Link to="/settings" className="underline">
        Set them
      </Link>
    </p>
  );
}

export function AppShell() {
  const { status, expire } = useSession();
  const signedIn = status === "signed-in";
  const live = useLiveEvents(signedIn, expire);
  const { pathname } = useLocation();
  return (
    <div className="flex h-full flex-col">
      <TitleBar live={live} />
      {signedIn && pathname !== "/settings" && <NoFoldersNotice />}
      <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <ScreenErrorBoundary key={pathname}>
          <Outlet />
        </ScreenErrorBoundary>
      </main>
    </div>
  );
}
