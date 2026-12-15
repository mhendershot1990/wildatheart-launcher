import type { OffloadRegistration, SwapDecision, UpdaterStatus } from "../../shared/copyd";
import { readManifestFiles } from "../copyd/ndjson";
import type { CopydService } from "../copyd/service";
import type { CommitOut, JobDetail, OffloadOut } from "../copyd/types";
import { checkKept, requireConfirmed, scanAndKeep, scanInner } from "./checks";
import type { EngineHolder } from "./holder";
import { OffloadSessions, type KeptScan } from "./sessions";

// The `copyd:*` and `updater:*` IPC handlers (copyd/WIRING.md), as a plain table so they can be
// tested without Electron. electron/engine/index.ts registers them with ipcMain.
//
// The renderer is not trusted with paths: scans and registered offloads stay here and the
// renderer passes ids (a scan id, an offload uuid, job ids checked against the offload).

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
  /** GET /offloads/{uuid} with the session: for starting an offload registered before a restart. */
  getOffload(uuid: string): Promise<OffloadOut>;
  sessions?: OffloadSessions;
}

type Handler = (...args: never[]) => unknown;

function requireString(value: unknown, what: string): string {
  if (typeof value !== "string" || !value) throw new Error(`${what} is required`);
  return value;
}

/** The registered offload to start: the one kept at registration, else the server's if pending. */
async function commitFor(deps: HandlerDeps, sessions: OffloadSessions, uuid: string) {
  const kept = sessions.commit(uuid);
  if (kept) return kept;
  const offload = await deps.getOffload(uuid);
  if (offload.status !== "pending") {
    throw new Error(
      `This offload is ${offload.status}; only a registered (pending) one can start.`,
    );
  }
  // plan_pages: the plan's first page says how many there are (copyd/plan.ts).
  const commit: CommitOut = {
    offload,
    card_format: "",
    clip_count: 0,
    files_by_plan_state: {},
    plan_pages: 1,
  };
  return commit;
}

/**
 * Commits the scan's offload: a staged one is first changed to match `reg` (PATCH); otherwise
 * it is staged now, and kept staged if the commit is refused, so trying again only PATCHes.
 */
async function commitScan(svc: CopydService, kept: KeptScan, reg: OffloadRegistration) {
  if (kept.staged) return svc.offloads.commitStaged(kept.staged, reg, kept.scan);
  kept.staged = await svc.offloads.stage(reg, kept.scan);
  return svc.offloads.commit(kept.staged, kept.scan);
}

/** Rejects job ids that aren't this offload's jobs in this workstation's helper. */
async function checkJobs(svc: CopydService, offloadUuid: string, jobIds: unknown[]) {
  for (const jobId of jobIds) {
    const job = await svc.request<JobDetail>("job", {
      jobId: requireString(jobId, "The copy job"),
    });
    if (job.externalRef !== offloadUuid) throw new Error(`Job ${jobId} isn't part of this offload`);
  }
  return jobIds as string[];
}

function offloadHandlers(deps: HandlerDeps, sessions: OffloadSessions): Record<string, Handler> {
  const svc = () => deps.engine.get();
  return {
    "copyd:scan": async (mountPath: string) =>
      scanAndKeep(svc, sessions, requireString(mountPath, "A source folder")),
    "copyd:scan-inner": async (scanId: string) => scanInner(svc, sessions, scanId),
    "copyd:check-targets": async (offloadUuid: string) => checkKept(svc, sessions, offloadUuid),
    "copyd:manifest": async (scanId: string) =>
      readManifestFiles(sessions.scan(scanId).scan.manifestPath),
    "copyd:stage": async (reg: OffloadRegistration, scanId: string) => {
      const kept = sessions.scan(scanId);
      if (kept.staged) return kept.staged.offload;
      const body = { ...reg, source_root: kept.source };
      kept.staged = await (await svc()).offloads.stage(body, kept.scan);
      return kept.staged.offload;
    },
    "copyd:register": async (reg: OffloadRegistration, scanId: string) => {
      const kept = sessions.scan(scanId);
      const roll_name = reg.roll_name ?? kept.withdrawnRoll;
      const body = { ...reg, source_root: kept.source, ...(roll_name ? { roll_name } : {}) };
      const commit = await commitScan(await svc(), kept, body);
      // Committed: the scan stays (until the copy starts) so a withdrawn registration can be
      // made again, e.g. with the existing targets excluded; it stages afresh then.
      kept.staged = undefined;
      sessions.keepCommit(commit, scanId);
      return commit;
    },
    "copyd:discard": async (scanId: string, keepScan?: boolean) => {
      const kept = keepScan === true ? sessions.scan(scanId) : sessions.dropScan(scanId);
      const staged = kept?.staged;
      if (!kept || !staged) return;
      kept.staged = undefined;
      await (await svc()).offloads.cancel(staged.offload.uuid);
    },
    "copyd:start": async (offloadUuid: string, options?: unknown) => {
      const uuid = requireString(offloadUuid, "The offload");
      const commit = await commitFor(deps, sessions, uuid);
      const overwrite = await requireConfirmed(svc, sessions, commit, options);
      // offloads.start keeps only the copy settings from options (copyd/offload.ts copyOptions);
      // wah-copyd may replace existing targets only when the user confirmed it.
      const started = await (await svc()).offloads.start(commit, options as never, overwrite);
      sessions.dropScan(sessions.kept(uuid)?.scanId);
      sessions.forget(uuid);
      return started;
    },
    "copyd:retry": async (offloadUuid: string, jobId: string, destinationLabel?: string) => {
      const uuid = requireString(offloadUuid, "The offload");
      const service = await svc();
      await checkJobs(service, uuid, [jobId]);
      return service.offloads.retry(uuid, jobId, destinationLabel);
    },
    "copyd:cancel": async (offloadUuid: string, jobIds: string[] = []) => {
      const uuid = requireString(offloadUuid, "The offload");
      const service = await svc();
      await service.offloads.cancel(uuid, await checkJobs(service, uuid, jobIds));
      const scan = sessions.scanOf(uuid);
      if (scan) scan.withdrawnRoll = sessions.commit(uuid)?.offload.roll_name;
      sessions.forget(uuid);
    },
  };
}

function engineControl({ engine, agentKey }: HandlerDeps): Record<string, Handler> {
  const svc = () => engine.get();
  return {
    "copyd:status": () => engine.status(),
    "copyd:pause": async (jobId: string) => (await svc()).request("pause", { jobId }),
    "copyd:resume": async (jobId: string) => (await svc()).request("resume", { jobId }),
    "copyd:jobs": async (limit = 50) =>
      (await svc()).request<{ jobs: unknown[] }>("jobs", { limit }).then((r) => r.jobs),
    "copyd:set-agent-key": async (key: string) => {
      agentKey.save(requireString(key, "The key"));
      // Events spooled while there was no key can go out now (if the helper is up).
      engine.resumeSender();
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
  const sessions = deps.sessions ?? new OffloadSessions();
  return { ...offloadHandlers(deps, sessions), ...engineControl(deps), ...updaterHandlers(deps) };
}
