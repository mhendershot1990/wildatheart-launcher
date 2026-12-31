import { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { HashRouter, Navigate, Route, Routes } from "react-router";
import { ApiError } from "@/api/client";
import { useRegisterThisMac } from "@/api/thisMac";
import { AppShell } from "@/components/shell/AppShell";
import { ToastProvider } from "@/components/ui/Toast";
import { ChangePassword } from "@/screens/ChangePassword";
import { Copies } from "@/screens/copies/Copies";
import { Login } from "@/screens/Login";
import { ProjectPicker } from "@/screens/projects/ProjectPicker";
import { Splash } from "@/screens/Splash";
import { RawMedia } from "@/screens/media/RawMedia";
import { Proxies } from "@/screens/media/Proxies";
import { Volumes } from "@/screens/offload/Volumes";
import { Offloads } from "@/screens/offload/Offloads";
import { Jobs } from "@/screens/transcode/Jobs";
import { Settings } from "@/screens/settings/Settings";
import { SessionProvider, useSession } from "@/state/session";

function newQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 15_000,
        // Client errors (401/403/404/422) won't fix themselves; retry only network/5xx.
        retry: (count, err) =>
          count < 2 && !(err instanceof ApiError && err.status >= 400 && err.status < 500),
      },
    },
  });
}

function AppRoutes() {
  const { status, info } = useSession();
  const ready = status === "signed-in" && !info?.must_change_password;
  const registered = useRegisterThisMac(ready);
  if (status === "loading") return <Splash />;
  if (status === "signed-out") return <Login />;
  if (info?.must_change_password) return <ChangePassword />;
  if (!registered) return <Splash />;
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

export function App() {
  const [client] = useState(newQueryClient);
  return (
    <QueryClientProvider client={client}>
      <ToastProvider>
        <SessionProvider>
          <HashRouter>
            <Routes>
              <Route path="/copy" element={<Copies />} />
              <Route path="*" element={<AppRoutes />} />
            </Routes>
          </HashRouter>
        </SessionProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}
