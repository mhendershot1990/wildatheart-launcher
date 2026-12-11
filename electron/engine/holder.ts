import type { CopydEvent, CopydStatus as SharedStatus } from "../../shared/copyd";
import type { CopydService, CopydStatus } from "../copyd/service";

// Owns the copy-engine service for the app's lifetime. The helper binary can be missing (a dev
// machine mid-rebuild, a broken install): then the engine reports `unavailable` with the reason
// and the next call tries again, instead of the app failing at start-up. Electron-free.

export interface EngineHolderDeps {
  /** Builds the service; throws if the helper binary can't be found. */
  create: () => CopydService;
  onEvent: (event: CopydEvent) => void;
  onStatus: (status: SharedStatus) => void;
}

const IDLE_SENDER: CopydStatus["sender"] = { state: "stopped", pending: 0, sent: 0, rejected: 0 };

export const FAILED =
  "Copy engine is older than its database: ask an admin to promote a newer launcher.";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

export class EngineHolder {
  private service: CopydService | null = null;
  private starting: Promise<CopydService> | null = null;
  private error: string | null = null;

  constructor(private readonly deps: EngineHolderDeps) {}

  /** The running service, starting it first if needed. Rejects with why it can't run. */
  get(): Promise<CopydService> {
    if (this.service && this.service.status().helper === "ready") {
      return Promise.resolve(this.service);
    }
    // A permanent fatal (store_newer_than_helper): restarting can't help (copyd/WIRING.md).
    if (this.service?.status().helper === "failed") return Promise.reject(new Error(FAILED));
    this.starting ??= this.boot().finally(() => {
      this.starting = null;
    });
    return this.starting;
  }

  /** The service if it was ever built (for status/stop), without starting anything. */
  get current(): CopydService | null {
    return this.service;
  }

  status(): SharedStatus {
    if (this.service) {
      const status = this.service.status();
      if (status.helper === "failed") return { ...status, error: FAILED };
      return { ...status, error: status.helper === "ready" ? null : this.error };
    }
    const helper = this.starting ? "starting" : "unavailable";
    return {
      helper,
      version: null,
      protocol: null,
      spool: null,
      sender: IDLE_SENDER,
      error: this.error,
    };
  }

  async stop(): Promise<void> {
    await this.service?.stop();
  }

  private async boot(): Promise<CopydService> {
    try {
      this.service ??= this.build();
      await this.service.start();
      this.error = null;
      return this.service;
    } catch (err) {
      this.error = message(err);
      throw err;
    } finally {
      this.deps.onStatus(this.status());
    }
  }

  private build(): CopydService {
    const service = this.deps.create();
    service.onEvent((event) => this.deps.onEvent(event));
    service.onStatus(() => this.deps.onStatus(this.status()));
    return service;
  }
}
