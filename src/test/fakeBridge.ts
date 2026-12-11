import { vi } from "vitest";
import type {
  ApiRequest,
  ApiResult,
  LauncherBridge,
  LauncherSettings,
  SessionInfo,
} from "../../shared/bridge";
import { clips, proxyPresets, rolls } from "./fixtures/media";
import { offloads, proxyJobs, renderNodes, volumes } from "./fixtures/offload";
import { cameras, health, projectDetail, projects, session, shootDays } from "./fixtures/projects";

const page = <T>(items: T[]) => ({ items, next_cursor: null });

// GET routes the screens use, answered from fixtures. Anything else returns 404.
const ROUTES: Array<[RegExp, (m: RegExpMatchArray) => unknown]> = [
  [/^\/health$/, () => health],
  [
    /^\/me$/,
    () => ({
      actor: "user:dit.sam",
      user_uuid: "u-01",
      role: "producer",
      scopes: [],
      must_change_password: false,
    }),
  ],
  [/^\/projects$/, () => page(projects)],
  [/^\/projects\/([^/]+)$/, (m) => projectDetail(m[1])],
  [/^\/projects\/[^/]+\/shoot-days$/, () => page(shootDays)],
  [/^\/projects\/[^/]+\/cameras$/, () => page(cameras)],
  [/^\/projects\/[^/]+\/rolls$/, () => page(rolls)],
  [/^\/projects\/[^/]+\/clips$/, () => page(clips)],
  [/^\/offloads$/, () => page(offloads)],
  [/^\/offloads\/([^/]+)$/, (m) => offloads.find((o) => o.uuid === m[1])],
  [/^\/proxy-presets$/, () => page(proxyPresets)],
  [/^\/proxy-jobs$/, () => page(proxyJobs)],
  [/^\/render-nodes$/, () => page(renderNodes)],
];

function answer(req: ApiRequest): ApiResult {
  for (const [pattern, handler] of ROUTES) {
    const match = req.method === "GET" ? req.path.match(pattern) : null;
    if (match) return { ok: true, status: 200, data: handler(match) };
  }
  return {
    ok: false,
    status: 404,
    error: { code: "not_found", message: `No fixture for ${req.method} ${req.path}` },
  };
}

const settings: LauncherSettings = {
  serverUrl: "https://wah-db.local",
  workstationId: "w-9",
  nasMountPath: "/Volumes/WAH-RAID",
  shuttleTemplate: "{project_code}/D{day:02}/{camera}/{roll}",
  resolveAppPath: "/Applications/DaVinci Resolve/DaVinci Resolve.app",
  useAsRenderNode: false,
  showInMenuBar: true,
  notifications: true,
};

const notImplemented = () => Promise.reject(new Error("not implemented yet"));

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
    events: {
      start: async () => {},
      stop: async () => {},
      onEvent: () => () => {},
      onState: () => () => {},
    },
    volumes: { list: async () => volumes, eject: async () => {} },
    shell: { reveal: async () => {}, chooseFolder: async () => null },
    offshoot: {
      status: notImplemented,
      installHooks: notImplemented,
      setHookKey: notImplemented,
      startOffload: notImplemented,
      restartTransfer: notImplemented,
    },
    resolve: { openClip: notImplemented, relinkProxies: notImplemented },
    card: { scan: notImplemented },
  };
  window.launcher = bridge;
  return bridge;
}
