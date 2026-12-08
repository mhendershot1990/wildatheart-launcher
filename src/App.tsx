import { HashRouter, Navigate, Route, Routes } from "react-router";
import { AppShell } from "@/components/shell/AppShell";
import { ToastProvider } from "@/components/ui/Toast";
import { Login } from "@/screens/Login";
import { ProjectPicker } from "@/screens/ProjectPicker";
import { RawMedia } from "@/screens/media/RawMedia";
import { Proxies } from "@/screens/media/Proxies";
import { Volumes } from "@/screens/offload/Volumes";
import { Offloads } from "@/screens/offload/Offloads";
import { Jobs } from "@/screens/transcode/Jobs";
import { Settings } from "@/screens/settings/Settings";
import { SessionProvider, useSession } from "@/state/session";
import type { Me } from "@/types/api";

function AppRoutes() {
  const { user } = useSession();
  if (!user) return <Login />;
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route path="/projects" element={<ProjectPicker />} />
        <Route path="/p/:projectId">
          <Route index element={<Navigate to="media" replace />} />
          <Route path="media" element={<RawMedia />} />
          <Route path="proxies" element={<Proxies />} />
          <Route path="volumes" element={<Volumes />} />
          <Route path="offloads" element={<Offloads />} />
          <Route path="jobs" element={<Jobs />} />
        </Route>
        <Route path="/settings" element={<Settings />} />
        <Route path="*" element={<Navigate to="/projects" replace />} />
      </Route>
    </Routes>
  );
}

export function App({ initialUser }: { initialUser?: Me | null }) {
  return (
    <SessionProvider initialUser={initialUser}>
      <ToastProvider>
        <HashRouter>
          <AppRoutes />
        </HashRouter>
      </ToastProvider>
    </SessionProvider>
  );
}
