import { vi } from "vitest";
import type {
  ApiRequest,
  ApiResult,
  LauncherBridge,
  LauncherSettings,
  SessionInfo,
} from "../../shared/bridge";
import type { CopydEvent } from "../../shared/copyd";
import { health, job, session, storageRoots, workstation } from "./fixtures";

// What the server answers, by path. A GET of anything else returns 404.
const ANSWERS: Record<string, unknown> = {
  "/health": health,
  "/me": { must_change_password: false },
  "/workstation": workstation,
  "/storage-roots": storageRoots,
};

function answer({ method, path }: ApiRequest): ApiResult {
  if (method !== "GET") return { ok: true, status: 200, data: null };
  if (path in ANSWERS) return { ok: true, status: 200, data: ANSWERS[path] };
  const message = `No fixture for ${path}`;
  return { ok: false, status: 404, error: { code: "not_found", message } };
}

const settings: LauncherSettings = {
  serverUrl: "https://wah-db.local",
  workstationId: "w-9",
  resolveAppPath: "/Applications/DaVinci Resolve/DaVinci Resolve.app",
  proxyPreset: "",
  proxyProject: "Relay Proxies",
};

/** Helper events pushed by tests through `emitCopyd`. */
const copydListeners = new Set<(event: CopydEvent) => void>();

export function emitCopyd(event: CopydEvent): void {
  copydListeners.forEach((l) => l(event));
}

export function installFakeBridge(signedIn: SessionInfo | null = session): LauncherBridge {
  const bridge: LauncherBridge = {
    platform: "darwin",
    getVersion: async () => "0.1.0",
    settings: { get: async () => settings, update: async (patch) => ({ ...settings, ...patch }) },
    auth: {
      current: async () => signedIn,
      login: vi.fn(async () => ({ ok: true as const, status: 200, data: session })),
      logout: vi.fn(async () => {}),
    },
    api: { request: vi.fn(async (req: ApiRequest) => answer(req)) },
    thisMac: {
      register: vi.fn(async () => ({ ok: true as const, status: 200, data: workstation })),
      connected: async (folders) => folders,
    },
    events: {
      start: async () => {},
      stop: async () => {},
      onState: () => () => {},
    },
    shell: { reveal: async () => {}, chooseFolder: async () => null },
    copyd: {
      status: async () => ({ helper: "ready", error: null }),
      onEvent: (cb) => {
        copydListeners.add(cb);
        return () => copydListeners.delete(cb);
      },
      onStatus: () => () => {},
    },
    copies: {
      start: vi.fn(async () => job()),
      list: vi.fn(async () => []),
      result: vi.fn(async () => ({ backups: [], files: [], hidden: 0 })),
      cancel: vi.fn(async () => {}),
      pause: vi.fn(async () => {}),
      resume: vi.fn(async () => {}),
      retry: vi.fn(async () => {}),
      folders: vi.fn(async () => ({ isCard: false, folders: [], looseFiles: 0 })),
      target: vi.fn(async () => "/Volumes/NAS/x"),
      startOnServer: vi.fn(async () => [job()]),
      registration: vi.fn(async () => null),
      registerAgain: vi.fn(async () => {}),
      proxySetup: vi.fn(async () => ({ presets: ["Small", "Large"] })),
      proxyState: vi.fn(async () => null),
      makeAgain: vi.fn(async () => {}),
      stopMaking: vi.fn(async () => {}),
    },
    updater: {
      status: async () => null,
      check: async () => null,
      relaunch: async () => ({ ok: false, reason: "updates only run in the installed app" }),
      onStatus: () => () => {},
    },
  };
  window.launcher = bridge;
  return bridge;
}
