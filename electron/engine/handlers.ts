import type {
  CommitOut,
  CopyOptions,
  OffloadRegistration,
  ScanResult,
  SwapDecision,
  UpdaterStatus,
} from "../../shared/copyd";
import type { CommitOut as MainCommit } from "../copyd/types";
import type { EngineHolder } from "./holder";

// The `copyd:*` and `updater:*` IPC handlers (copyd/WIRING.md), as a plain table so they can be
// tested without Electron. electron/engine/ipc.ts registers them with ipcMain.

export interface AgentKeyStore {
  save(key: string): void;
  has(): boolean;
}

export interface UpdaterAccess {
  status(): UpdaterStatus | null;
  check(): Promise<UpdaterStatus | null>;
  relaunch(): Promise<SwapDecision>;
}

export interface HandlerDeps {
  engine: EngineHolder;
  agentKey: AgentKeyStore;
  updater: UpdaterAccess;
}

type Handler = (...args: never[]) => unknown;

function requireString(value: unknown, what: string): string {
  if (typeof value !== "string" || !value) throw new Error(`${what} is required`);
  return value;
}

function copydHandlers({ engine, agentKey }: HandlerDeps): Record<string, Handler> {
  const svc = () => engine.get();
  return {
    "copyd:status": () => engine.status(),
    "copyd:scan": async (mountPath: string) =>
      (await svc()).offloads.scan(requireString(mountPath, "A source folder")),
    "copyd:register": async (reg: OffloadRegistration, scan: ScanResult) =>
      (await svc()).offloads.register(reg, scan),
    "copyd:start": async (commit: CommitOut, options?: CopyOptions) =>
      (await svc()).offloads.start(commit as MainCommit, options),
    "copyd:retry": async (offloadUuid: string, jobId: string, destinationLabel?: string) =>
      (await svc()).offloads.retry(
        requireString(offloadUuid, "The offload"),
        requireString(jobId, "The copy job"),
        destinationLabel,
      ),
    "copyd:cancel": async (offloadUuid: string, jobIds: string[] = []) =>
      (await svc()).offloads.cancel(requireString(offloadUuid, "The offload"), jobIds),
    "copyd:pause": async (jobId: string) => (await svc()).request("pause", { jobId }),
    "copyd:resume": async (jobId: string) => (await svc()).request("resume", { jobId }),
    "copyd:jobs": async (limit = 50) =>
      (await svc()).request<{ jobs: unknown[] }>("jobs", { limit }).then((r) => r.jobs),
    "copyd:set-agent-key": async (key: string) => {
      agentKey.save(requireString(key, "The key"));
      // Events spooled while there was no key can go out now (if the helper is up).
      void engine.current?.sender.kick();
    },
    "copyd:has-agent-key": () => agentKey.has(),
  };
}

function updaterHandlers({ updater }: HandlerDeps): Record<string, Handler> {
  return {
    "updater:status": () => updater.status(),
    "updater:check": () => updater.check(),
    "updater:relaunch": () => updater.relaunch(),
  };
}

export function engineHandlers(deps: HandlerDeps): Record<string, Handler> {
  return { ...copydHandlers(deps), ...updaterHandlers(deps) };
}
