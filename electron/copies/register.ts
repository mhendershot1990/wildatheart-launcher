import fs from "node:fs";
import path from "node:path";
import type { Registration } from "../../shared/copies";
import type { CopydClient } from "../copyd/flowContext";
import type { ApiResult, ServerClient } from "../copyd/serverClient";
import type { CopydEvent, JobDetail } from "../copyd/types";
import { readClips } from "./clipList";
import { clipMessages, type ServerTag, tagOf } from "./clips";
import { type Footage, footageOf } from "../proxies/footage";

// Registers a verified copy's clips on the server. What it couldn't send waits in a file, so it
// survives a restart or a server that is down.

export interface RegisterDeps {
  copyd: () => Promise<CopydClient>;
  server: ServerClient;
  serverUrl: () => string;
  /** Where the state of every copy is kept. */
  file: string;
  onRegistered: (jobId: string, tag: ServerTag, footage: Footage[]) => void;
}

type Failure = Extract<ApiResult, { ok: false }>;

/** Trying again later can help: no connection, a server error, or nobody is signed in. */
const isTemporary = ({ status }: Failure) => status === 0 || status === 401 || status >= 500;

function readStates(file: string): Record<string, Registration> {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, Registration>;
  } catch {
    return {};
  }
}

export function createRegister({ copyd, server, serverUrl, file, onRegistered }: RegisterDeps) {
  const states = readStates(file);
  const sending = new Set<string>();

  function save(jobId: string, state?: Registration): void {
    if (state) states[jobId] = state;
    else delete states[jobId];
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(`${file}.new`, JSON.stringify(states));
    fs.renameSync(`${file}.new`, file);
  }

  async function sendClips(job: JobDetail, metadata: string): Promise<Registration> {
    const client = await copyd();
    const { transferLogPath: transferLog } = await client.request<{ transferLogPath: string }>(
      "transferLog",
      { jobId: job.jobId },
    );
    const clips = await readClips(client, transferLog);
    const tag = tagOf(job)!;
    const sent = new Set<string>();
    const footage: Footage[] = [];
    for await (const body of clipMessages(job, tag, { transferLog, clips, metadata })) {
      const answer = await server.call("POST", "/api/v2/assets", { body });
      if (!answer.ok) {
        const problem = `${body.name}: ${answer.error.message}`;
        return { state: isTemporary(answer) ? "waiting" : "refused", problem };
      }
      // The card's own files go along, but aren't a clip.
      if (body.files.some((f) => !f.sidecar)) sent.add(body.id);
      footage.push(...footageOf(body, tag.folder, job.destinations[0].rootPath));
    }
    onRegistered(job.jobId, tag, footage);
    return { state: "done", clips: sent.size };
  }

  async function send(jobId: string, metadata: string): Promise<void> {
    if (sending.has(jobId)) return;
    sending.add(jobId);
    try {
      const job = await (await copyd()).request<JobDetail>("job", { jobId });
      if (job.state === "completed" && tagOf(job)?.serverUrl === serverUrl()) {
        save(jobId, await sendClips(job, metadata));
      }
    } catch (err) {
      save(jobId, { state: "refused", problem: err instanceof Error ? err.message : String(err) });
    } finally {
      sending.delete(jobId);
    }
  }

  /** Reads the clips' metadata again, which ends in `metadataReady` and so sends them. */
  async function readAgain(jobId: string): Promise<void> {
    const client = await copyd();
    const job = await client.request<JobDetail>("job", { jobId });
    if (job.state === "completed") await client.request("probe", { jobId });
    if (job.state === "cancelled") save(jobId);
  }

  return {
    /** A copy has started: its clips are to be registered. A tiny one may be done already. */
    expect(jobId: string): void {
      if (!states[jobId]) save(jobId, { state: "waiting" });
    },
    registration: (jobId: string): Registration | null => states[jobId] ?? null,
    async registerAgain(jobId: string): Promise<void> {
      save(jobId, { state: "waiting" });
      await readAgain(jobId);
    },
    /** Sends what is still waiting, if the server answers. */
    async sendWaiting(): Promise<void> {
      const waiting = Object.keys(states).filter((id) => states[id].state === "waiting");
      if (waiting.length === 0) return;
      if (!(await server.call("GET", "/api/v2/schema")).ok) return;
      for (const jobId of waiting) await readAgain(jobId).catch(() => undefined);
    },
    /** A copy's metadata is read once every file is verified: then its clips are sent. */
    onEvent(event: CopydEvent): void {
      const jobId = String(event.jobId);
      if (event.event === "metadataReady") void send(jobId, String(event.metadataPath));
    },
  };
}
