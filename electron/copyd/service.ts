import fs from "node:fs";
import path from "node:path";
import type { CopydEvent } from "../../shared/copyd";
import type { CopydProcess, CopydState } from "./process";
import type { CopydClient, ReadyEvent } from "./types";

// The supervised helper, checked when it starts. Electron-free; see ./electron.ts for the wiring.

export interface CopydService extends CopydClient {
  start(): Promise<void>;
  stop(): Promise<void>;
  readonly state: CopydState;
  /** Every helper event line (progress, jobState, metadataReady, ...). */
  onEvent(listener: (event: CopydEvent) => void): void;
  onState(listener: () => void): void;
}

const PROTOCOL = "wah-copyd/1";

/** wah-copyd keeps a file of every event for a server that no longer takes them. */
function clearEvents({ spool }: ReadyEvent): void {
  if (!fs.existsSync(spool)) return;
  const files = fs.readdirSync(spool).filter((name) => name.endsWith(".json"));
  for (const name of files) fs.rmSync(path.join(spool, name), { force: true });
}

export function createCopydService(helper: CopydProcess): CopydService {
  return {
    async start() {
      const ready = await helper.start();
      if (ready.protocol !== PROTOCOL) {
        await helper.stop();
        throw new Error(`wah-copyd speaks ${ready.protocol}; Relay needs ${PROTOCOL}`);
      }
      clearEvents(ready);
    },
    stop: () => helper.stop(),
    get state() {
      return helper.state;
    },
    request: (cmd, params, timeoutMs) => helper.request(cmd, params, timeoutMs),
    onEvent: (listener) => void helper.on("event", listener),
    onState: (listener) => void helper.on("state", listener),
  };
}
