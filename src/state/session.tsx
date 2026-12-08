import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { me } from "@/mock/projects";
import type { Me } from "@/types/api";

// Mock session. Later: POST /api/v1/auth/login, token in Electron safeStorage.
interface Session {
  user: Me | null;
  serverOnline: boolean;
  signIn: () => void;
  signOut: () => void;
}

const SessionContext = createContext<Session | null>(null);

export function SessionProvider({
  children,
  initialUser = null,
}: {
  children: ReactNode;
  initialUser?: Me | null;
}) {
  const [user, setUser] = useState<Me | null>(initialUser);
  const value = useMemo<Session>(
    () => ({ user, serverOnline: true, signIn: () => setUser(me), signOut: () => setUser(null) }),
    [user],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): Session {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession outside SessionProvider");
  return ctx;
}
