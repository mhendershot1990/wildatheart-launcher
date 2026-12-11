import { createOffloadFlow, type OffloadFlow, type OffloadStep } from "./offload";
import type { CopydProcess, CopydState } from "./process";
import type { ServerClient } from "./serverClient";
import { createSpoolSender, type SenderStatus, type SpoolSender } from "./spoolSender";
import type { CopydEvent, JsonObject, ReadyEvent } from "./types";

// One object the IPC layer talks to: the supervised helper, the offload flow and the spool
// sender. Electron-free (everything injected); see ./electron.ts for the real wiring and
// WIRING.md for the IPC channels.

/** Helper events that mean a new spool file may exist. */
const SPOOLING_EVENTS = new Set([
  "ready",
  "jobAccepted",
  "jobState",
  "jobCompleted",
  "fileFinished",
  "volumeRemoved",
  "metadataReady",
]);

export interface CopydServiceDeps {
  process: CopydProcess;
  /** Session-authenticated client for /api/v1 (registration, plan, retry, cancel). */
  server: ServerClient;
  /** Client for /hooks/transfer/events and the uploads (copy_agent key, else the session). */
  hookServer: ServerClient;
  /** Where plan files are written before startJob. */
  planDir: string;
  onProgress?: (step: OffloadStep, detail?: JsonObject) => void;
}

export interface CopydStatus {
  helper: CopydState;
  version: string | null;
  protocol: string | null;
  spool: string | null;
  sender: SenderStatus;
}

export interface CopydService {
  start(): Promise<ReadyEvent>;
  stop(): Promise<void>;
  status(): CopydStatus;
  /** Raw wah-copyd command (jobs, job, pause, resume, ...). */
  request<T = JsonObject>(cmd: string, params?: JsonObject): Promise<T>;
  offloads: OffloadFlow;
  sender: SpoolSender;
  /** Every helper event line (progress, fileFinished, jobState, ...). */
  onEvent(listener: (event: CopydEvent) => void): () => void;
  onStatus(listener: (status: CopydStatus) => void): () => void;
}

const PROTOCOL = "wah-copyd/1";

export function createCopydService(deps: CopydServiceDeps): CopydService {
  const helper = deps.process;
  const statusListeners = new Set<(status: CopydStatus) => void>();
  const status = (): CopydStatus => ({
    helper: helper.state,
    version: helper.info?.version ?? null,
    protocol: helper.info?.protocol ?? null,
    spool: helper.info?.spool ?? null,
    sender: sender.current,
  });
  const notify = () => statusListeners.forEach((l) => l(status()));
  const sender = createSpoolSender({
    server: deps.hookServer,
    spoolDir: () => helper.info?.spool ?? null,
    regenerateTransferLog: async (jobId) =>
      (await helper.request<{ transferLogPath: string }>("transferLog", { jobId })).transferLogPath,
    onStatus: notify,
  });
  const offloads = createOffloadFlow({
    copyd: helper,
    server: deps.server,
    planDir: deps.planDir,
    holdUploads: (fn) => sender.hold(fn),
    onProgress: deps.onProgress,
  });

  helper.on("event", (event: CopydEvent) => {
    if (SPOOLING_EVENTS.has(event.event)) void sender.kick();
  });
  helper.on("state", notify);

  return {
    async start() {
      const ready = await helper.start();
      if (ready.protocol !== PROTOCOL) {
        await helper.stop();
        throw new Error(`wah-copyd speaks ${ready.protocol}; this launcher needs ${PROTOCOL}`);
      }
      sender.start();
      return ready;
    },
    async stop() {
      sender.stop();
      await helper.stop();
    },
    status,
    request: (cmd, params) => helper.request(cmd, params),
    offloads,
    sender,
    onEvent(listener) {
      helper.on("event", listener);
      return () => helper.off("event", listener);
    },
    onStatus(listener) {
      statusListeners.add(listener);
      return () => statusListeners.delete(listener);
    },
  };
}
