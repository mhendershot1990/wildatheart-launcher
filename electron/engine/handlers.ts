import type {
  JobsAdded,
  OffloadRegistration,
  SwapDecision,
  UpdaterStatus,
} from "../../shared/copyd";
import { readManifestFiles } from "../copyd/ndjson";
import type { CopydService } from "../copyd/service";
import type { JobDetail, OffloadOut } from "../copyd/types";
import { checkKept, requireConfirmed, scanAndKeep, scanInner } from "./checks";
import type { EngineHolder } from "./holder";
import { OffloadSessions, type KeptScan } from "./sessions";

// The `copyd:*` and `updater:*` IPC handlers (copyd/WIRING.md), as a plain table so they can be
// tested without Electron. electron/engine/index.ts registers them with ipcMain.
//
// The renderer is not trusted with paths: scans and registered offloads stay here and the
// renderer passes ids (a scan id, an offload or copy job uuid, job ids checked against them).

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
  /** GET /offloads/{uuid} with the session: which copy jobs are its own. */
  getOffload(uuid: string): Promise<OffloadOut>;
  sessions?: OffloadSessions;
}

type Handler = (...args: never[]) => unknown;

function requireString(value: unknown, what: string): string {
  if (typeof value !== "string" || !value) throw new Error(`${what} is required`);
  return value;
}

/** Rejects job ids that aren't jobs of these copy jobs in this workstation's helper. */
async function checkJobs(svc: CopydService, copyJobs: string[], jobIds: unknown[]) {
  for (const jobId of jobIds) {
    const job = await svc.request<JobDetail>("job", {
      jobId: requireString(jobId, "The copy job"),
    });
    if (!copyJobs.includes(job.externalRef ?? "")) {
      throw new Error(`Job ${jobId} isn't part of this offload`);
    }
  }
  return jobIds as string[];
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

type Svc = () => Promise<CopydService>;

function wizardHandlers(svc: Svc, sessions: OffloadSessions): Record<string, Handler> {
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
      const commit = await commitScan(await svc(), kept, { ...reg, source_root: kept.source });
      // Committed: the scan stays (until the copy starts) so a withdrawn registration can be
      // made again, e.g. with the existing targets skipped; it stages afresh then.
      kept.staged = undefined;
      sessions.keepCommit({ commit, scanId, added: false });
      return commit;
    },
    "copyd:add-jobs": async (offloadUuid: string, body: JobsAdded, scanId: string) => {
      const uuid = requireString(offloadUuid, "The offload");
      sessions.scan(scanId); // the source must have been scanned here
      const commit = await (await svc()).offloads.addJobs(uuid, body);
      sessions.keepCommit({ commit, scanId, added: true });
      return commit;
    },
    "copyd:discard": async (scanId: string) => {
      const staged = sessions.dropScan(scanId)?.staged;
      if (staged) await (await svc()).offloads.cancel(staged.offload.uuid);
    },
    "copyd:withdraw": async (offloadUuid: string) => {
      const kept = sessions.waiting(offloadUuid);
      await (await svc()).offloads.withdraw(kept.commit, kept.added);
      sessions.forget(offloadUuid);
    },
    "copyd:start": async (offloadUuid: string, options?: unknown) => {
      const { commit, scanId } = sessions.waiting(offloadUuid);
      // wah-copyd may replace existing targets only when the user confirmed it.
      const overwrite = await requireConfirmed(svc, sessions, commit, options);
      const started = await (await svc()).offloads.start(commit, overwrite);
      sessions.dropScan(scanId);
      sessions.forget(offloadUuid);
      return started;
    },
  };
}

function jobHandlers(svc: Svc, deps: HandlerDeps): Record<string, Handler> {
  return {
    "copyd:retry": async (copyJobUuid: string, jobId: string, destinationLabel?: string) => {
      const uuid = requireString(copyJobUuid, "The copy job");
      const service = await svc();
      await checkJobs(service, [uuid], [jobId]);
      return service.offloads.retry(uuid, jobId, destinationLabel);
    },
    "copyd:cancel": async (offloadUuid: string, jobIds: string[] = []) => {
      const offload = await deps.getOffload(requireString(offloadUuid, "The offload"));
      const service = await svc();
      const mine = offload.jobs.map((job) => job.uuid);
      await service.offloads.cancel(offload.uuid, await checkJobs(service, mine, jobIds));
    },
    "copyd:cancel-job": async (copyJobUuid: string, jobIds: string[] = []) => {
      const uuid = requireString(copyJobUuid, "The copy job");
      const service = await svc();
      await service.offloads.cancelCopyJob(uuid, await checkJobs(service, [uuid], jobIds));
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
    /** Waiting jobs in the order they run. */
    "copyd:queue": async () =>
      (await svc()).request<{ queue: string[] }>("status").then((r) => r.queue),
    "copyd:move-job": async (jobId: string, direction: "up" | "down") =>
      (await svc()).request("moveJob", { jobId, direction }),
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
  const svc = () => deps.engine.get();
  return {
    ...wizardHandlers(svc, sessions),
    ...jobHandlers(svc, deps),
    ...engineControl(deps),
    ...updaterHandlers(deps),
  };
}
