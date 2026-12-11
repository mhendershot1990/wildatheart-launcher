import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { SessionInfo } from "../../shared/bridge";
import { ApiError, bridge } from "@/api/client";
import { system } from "@/api/endpoints";

type Status = "loading" | "signed-out" | "signed-in";

interface Session {
  status: Status;
  info: SessionInfo | null;
  /** Why the user was signed out (e.g. session expired), shown on the login screen. */
  notice: string | null;
  signIn: (username: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  expire: () => void;
  passwordChanged: () => void;
}

const SessionContext = createContext<Session | null>(null);

/** The stored session, checked against GET /me. A revoked or expired token signs out. */
async function restoreSession(): Promise<SessionInfo | null> {
  const current = await bridge().auth.current();
  if (!current) return null;
  try {
    const me = await system.me();
    return { ...current, must_change_password: me.must_change_password };
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      await bridge().auth.logout();
      return null;
    }
    return current; // server unreachable: stay signed in; screens show the connection error
  }
}

function useExpireOn401(expire: () => void) {
  const client = useQueryClient();
  useEffect(
    () =>
      client.getQueryCache().subscribe((event) => {
        const error = event.query.state.error;
        if (event.type === "updated" && error instanceof ApiError && error.status === 401) expire();
      }),
    [client, expire],
  );
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const [status, setStatus] = useState<Status>("loading");
  const [info, setInfo] = useState<SessionInfo | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    void restoreSession().then((current) => {
      setInfo(current);
      setStatus(current ? "signed-in" : "signed-out");
    });
  }, []);

  const signIn = useCallback(async (username: string, password: string) => {
    const result = await bridge().auth.login(username, password);
    if (!result.ok) throw new ApiError(result.status, result.error);
    setNotice(null);
    setInfo(result.data as SessionInfo);
    setStatus("signed-in");
  }, []);

  const signOut = useCallback(async () => {
    await bridge().auth.logout();
    client.clear();
    setInfo(null);
    setStatus("signed-out");
  }, [client]);

  const expire = useCallback(() => {
    void bridge().auth.logout();
    client.clear();
    setInfo(null);
    setNotice("Your session expired. Sign in again.");
    setStatus("signed-out");
  }, [client]);

  const passwordChanged = useCallback(() => {
    setInfo((i) => (i ? { ...i, must_change_password: false } : i));
  }, []);

  useExpireOn401(expire);
  const value = useMemo(
    () => ({ status, info, notice, signIn, signOut, expire, passwordChanged }),
    [status, info, notice, signIn, signOut, expire, passwordChanged],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): Session {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession outside SessionProvider");
  return ctx;
}
