import { vi } from "vitest";
import type {
  ApiRequest,
  ApiResult,
  LauncherBridge,
  LauncherSettings,
  SessionInfo,
} from "../../shared/bridge";
import { clips, rolls } from "./fixtures/media";
import type { CopydEvent, CopydStatus, JobDetail } from "../../shared/copyd";
import {
  commit,
  issues,
  job,
  offloads,
  planLine,
  noExisting,
  scanSummary,
  volumes,
} from "./fixtures/offload";
import {
  assetTypes,
  manifestFiles,
  pathTemplates,
  previewFor,
  storageRoots,
  workflows,
} from "./fixtures/preview";
import {
  cameras,
  health,
  projectDetail,
  folderPreviewFor,
  projectFields,
  projects,
  session,
  shootDays,
} from "./fixtures/projects";
import {
  clipDetail,
  jobDetails,
  presets,
  resolveJobs,
  resolveProjects,
  resolveReady,
  resolveWaiting,
  workstations,
} from "./fixtures/resolve";

const page = <T>(items: T[]) => ({ items, next_cursor: null });

// GET routes the screens use, answered from fixtures. Anything else returns 404.
const ROUTES: Array<[RegExp, (m: RegExpMatchArray, req: ApiRequest) => unknown]> = [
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
  [/^\/project-fields$/, () => projectFields],
  [/^\/projects\/([^/]+)$/, (m) => projectDetail(m[1])],
  [/^\/projects\/[^/]+\/shoot-days$/, () => page(shootDays)],
  [/^\/projects\/[^/]+\/cameras$/, () => page(cameras)],
  [/^\/projects\/[^/]+\/rolls$/, () => page(rolls)],
  [/^\/projects\/[^/]+\/clips$/, () => page(clips)],
  [/^\/offloads$/, () => page(offloads)],
  [/^\/offloads\/([^/]+)$/, (m) => offloads.find((o) => o.uuid === m[1])],
  [/^\/copy-jobs\/[^/]+\/plan$/, () => ({ lines: [planLine] })],
  [/^\/issues$/, (_m, req) => page(issues[String(req.query?.offload)] ?? [])],
  [/^\/workstation$/, () => workstations[0]],
  [/^\/clips\/([^/]+)$/, (m) => clipDetail(m[1])],
  [/^\/projects\/[^/]+\/resolve-projects$/, () => resolveProjects],
  [
    /^\/projects\/[^/]+\/path-templates$/,
    (_m, req) => pathTemplates.filter((p) => p.type === req.query?.type),
  ],
  [/^\/projects\/[^/]+\/workflows$/, () => workflows],
  [/^\/asset-types$/, () => assetTypes],
  [/^\/storage-roots$/, () => storageRoots],
  [/^\/render-presets$/, () => presets],
  [/^\/resolve-jobs$/, () => page(resolveJobs)],
  [/^\/resolve-jobs\/queue$/, () => resolveJobs.filter((j) => j.status !== "completed")],
  [/^\/resolve-jobs\/waiting$/, () => resolveWaiting],
  [/^\/resolve-jobs\/([^/]+)$/, (m) => jobDetails[m[1]]],
  [/^\/admin\/workstations$/, () => workstations],
];

// Creating POSTs the tests use: echo the body back as the new record.
const POSTS: Array<[RegExp, (req: ApiRequest) => unknown]> = [
  [/^\/projects$/, (req) => ({ ...projectDetail("p-new"), ...(req.body as object) })],
  [/^\/projects\/folder-preview$/, (req) => folderPreviewFor(req.body as never)],
  [/^\/projects\/[^/]+\/copy-plan\/preview$/, (req) => previewFor(req.body as never)],
  [/^\/(offloads|copy-jobs)\/([^/]+)\/cancel$/, () => ({})],
  [/^\/resolve-jobs\/[^/]+\/move$/, () => ({})],
  [/^\/copy-jobs\/[^/]+\/resolve$/, () => ({})],
  [/^\/projects\/([^/]+)\/cameras$/, (req) => ({ uuid: "c-new", ...(req.body as object) })],
  [/^\/projects\/([^/]+)\/shoot-days$/, (req) => ({ uuid: "sd-new", ...(req.body as object) })],
  [/^\/resolve-jobs$/, () => ({ jobs: [resolveJobs[1]] })],
];

// PATCHes the tests use: the project with the new values.
const PATCHES: Array<[RegExp, (m: RegExpMatchArray, req: ApiRequest) => unknown]> = [
  [/^\/projects\/([^/]+)$/, (m, req) => ({ ...projectDetail(m[1]), ...(req.body as object) })],
  [/^\/workstation$/, (_m, req) => ({ ...workstations[0], ...(req.body as object) })],
];

function answer(req: ApiRequest): ApiResult {
  for (const [pattern, handler] of PATCHES) {
    const match = req.method === "PATCH" ? req.path.match(pattern) : null;
    if (match) return { ok: true, status: 200, data: handler(match, req) };
  }
  for (const [pattern, handler] of POSTS) {
    if (req.method === "POST" && pattern.test(req.path)) {
      return { ok: true, status: 201, data: handler(req) };
    }
  }
  for (const [pattern, handler] of ROUTES) {
    const match = req.method === "GET" ? req.path.match(pattern) : null;
    if (match) return { ok: true, status: 200, data: handler(match, req) };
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
  resolveAppPath: "/Applications/DaVinci Resolve/DaVinci Resolve.app",
  showInMenuBar: true,
  notifications: true,
  proxyPreset: "",
  proxyProject: "Relay Proxies",
};

export const engineReady: CopydStatus = {
  helper: "ready",
  version: "0.4.0",
  protocol: "wah-copyd/1",
  spool: "/tmp/spool",
  sender: { state: "idle", pending: 0, sent: 0, rejected: 0 },
  error: null,
};

/** Helper events pushed by tests through `emitCopyd`. */
const copydListeners = new Set<(event: CopydEvent) => void>();

export function emitCopyd(event: CopydEvent): void {
  copydListeners.forEach((l) => l(event));
}

/** The local copy engine: answers from fixtures; tests override single methods with vi.fn. */
export function fakeCopyd(jobs: JobDetail[] = []): LauncherBridge["copyd"] {
  return {
    status: vi.fn(async () => engineReady),
    scan: vi.fn(async () => ({ ...scanSummary, scanId: "scan-1" })),
    scanInner: vi.fn(async () => ({ ...scanSummary, scanId: "scan-2" })),
    manifest: vi.fn(async () => manifestFiles),
    stage: vi.fn(async () => ({
      ...commit.offload,
      status: "registering" as const,
      uuid: "o-staged",
    })),
    register: vi.fn(async () => commit),
    addJobs: vi.fn(async () => commit),
    withdraw: vi.fn(async () => {}),
    cancelJob: vi.fn(async () => {}),
    queue: vi.fn(async () => []),
    moveJob: vi.fn(async () => {}),
    discard: vi.fn(async () => {}),
    checkTargets: vi.fn(async (offloadUuid: string) => noExisting(offloadUuid)),
    start: vi.fn(async () => ({
      offloadUuid: commit.offload.uuid,
      jobs: [{ copyJobUuid: "cj-9", label: "By hand", copyJob: job() }],
    })),
    retry: vi.fn(async (uuid: string, jobId: string) => ({
      job: job({ jobId, externalRef: uuid }),
      copyJob: commit.offload.jobs[0],
    })),
    cancel: vi.fn(async () => {}),
    pause: vi.fn(async () => ({})),
    resume: vi.fn(async () => ({})),
    jobs: vi.fn(async () => jobs),
    setAgentKey: vi.fn(async () => {}),
    hasAgentKey: vi.fn(async () => false),
    onEvent: (cb) => {
      copydListeners.add(cb);
      return () => copydListeners.delete(cb);
    },
    onStatus: () => () => {},
  };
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
      register: vi.fn(async () => ({ ok: true as const, status: 200, data: workstations[0] })),
      connected: async (folders) => folders,
    },
    events: {
      start: async () => {},
      stop: async () => {},
      onEvent: () => () => {},
      onState: () => () => {},
    },
    volumes: { list: async () => volumes, eject: async () => {} },
    shell: { reveal: async () => {}, chooseFolder: async () => null },
    copyd: fakeCopyd(),
    copies: {
      start: vi.fn(async () => job()),
      list: vi.fn(async () => []),
      result: vi.fn(async () => ({ backups: [], files: [], hidden: 0 })),
      cancel: vi.fn(async () => {}),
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
    resolve: { status: vi.fn(async () => resolveReady) },
  };
  window.launcher = bridge;
  return bridge;
}
