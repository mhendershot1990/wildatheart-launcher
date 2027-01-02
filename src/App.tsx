import { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { HashRouter, Navigate, Route, Routes } from "react-router";
import { ApiError } from "@/api/client";
import { AppShell } from "@/components/shell/AppShell";
import { ToastProvider } from "@/components/ui/Toast";
import { ChangePassword } from "@/screens/ChangePassword";
import { Copies } from "@/screens/copies/Copies";
import { Login } from "@/screens/Login";
import { Splash } from "@/screens/Splash";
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

function SignIn() {
  const { status } = useSession();
  if (status === "loading") return <Splash />;
  return status === "signed-in" ? <Navigate to="/" replace /> : <Login />;
}

function AppRoutes() {
  if (useSession().info?.must_change_password) return <ChangePassword />;
  return (
    <Routes>
      <Route path="/sign-in" element={<SignIn />} />
      <Route element={<AppShell />}>
        <Route path="/" element={<Copies />} />
        <Route path="/settings" element={<Settings />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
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
            <AppRoutes />
          </HashRouter>
        </SessionProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}
