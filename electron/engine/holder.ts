import type { CopydEvent, CopydStatus } from "../../shared/copyd";
import type { CopydService } from "../copyd/service";

// Owns the copy-engine service for the app's lifetime. The helper binary can be missing (a dev
// machine mid-rebuild, a broken install): then the engine reports `unavailable` with the reason
// and the next call tries again, instead of the app failing at start-up. Electron-free.

export interface EngineHolderDeps {
  /** Builds the service; throws if the helper binary can't be found. */
  create: () => CopydService;
  onEvent: (event: CopydEvent) => void;
  onStatus: (status: CopydStatus) => void;
}

export const FAILED =
  "Copy engine is older than its database: ask an admin to promote a newer Relay.";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

export class EngineHolder {
  private service: CopydService | null = null;
  private starting: Promise<CopydService> | null = null;
  private error: string | null = null;

  constructor(private readonly deps: EngineHolderDeps) {}

  /** The running service, starting it first if needed. Rejects with why it can't run. */
  get(): Promise<CopydService> {
    if (this.service?.state === "ready") return Promise.resolve(this.service);
    // A permanent fatal (store_newer_than_helper): restarting can't help (copyd/process.ts).
    if (this.service?.state === "failed") return Promise.reject(new Error(FAILED));
    this.starting ??= this.boot().finally(() => {
      this.starting = null;
      this.deps.onStatus(this.status());
    });
    return this.starting;
  }

  status(): CopydStatus {
    if (!this.service)
      return { helper: this.starting ? "starting" : "unavailable", error: this.error };
    const helper = this.service.state;
    if (helper === "failed") return { helper, error: FAILED };
    return { helper, error: helper === "ready" ? null : this.error };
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
    }
  }

  private build(): CopydService {
    const service = this.deps.create();
    service.onEvent((event) => this.deps.onEvent(event));
    service.onState(() => this.deps.onStatus(this.status()));
    return service;
  }
}
