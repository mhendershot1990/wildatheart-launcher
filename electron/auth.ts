import type { ApiResult, SessionInfo, SessionUser } from "../shared/bridge";
import { clearSession, readSessionInfo, saveSession } from "./credentials";
import { apiRequest } from "./http";
import { withKnownMac } from "./thisMac";

interface LoginResponse {
  token: string;
  expires_at: string;
  must_change_password: boolean;
  user: SessionUser;
}

/** POST /auth/login, keep the token in the Keychain, return everything except the token. */
export async function login(username: string, password: string): Promise<ApiResult> {
  clearSession();
  const result = await withKnownMac(() =>
    apiRequest({ method: "POST", path: "/auth/login", body: { username, password } }),
  );
  if (!result.ok) return result;
  const { token, ...rest } = result.data as LoginResponse;
  const info: SessionInfo = rest;
  saveSession(token, info);
  return { ok: true, status: result.status, data: info };
}

export async function logout(): Promise<void> {
  if (readSessionInfo()) await apiRequest({ method: "POST", path: "/auth/logout" });
  clearSession();
}

export function currentSession(): SessionInfo | null {
  return readSessionInfo();
}
