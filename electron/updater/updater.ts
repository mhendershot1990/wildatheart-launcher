import type { StagedLauncher } from "./launcher";
import type { SoftwareRelease } from "./nas";
import { compareVersions, UpdateRefused } from "./verify";

// Checks GET /api/v1/software at start-up, hourly and on demand (SSE `software.promoted`), then
// stages the launcher (applied on quit) and installs the Resolve plugin. Any version different
// from the promoted one is replaced, older included: promoting the previous build is the
// documented rollback (dev-docs/07). Electron-free; see ./electron.ts for the real wiring.

export type PackageState = "current" | "staged" | "installed" | "refused" | "error" | "skipped";

export interface PackageStatus {
  state: PackageState;
  current: string | null;
  promoted: string | null;
  /** The promoted build is older than the running one: an admin rolled back. */
  rollback?: boolean;
  message?: string;
}

export interface UpdaterStatus {
  checking: boolean;
  lastCheckedAt: string | null;
  launcher: PackageStatus;
  plugin: PackageStatus;
}

export interface UpdaterDeps {
  /** GET /api/v1/software (promoted builds only). */
  fetchSoftware: () => Promise<SoftwareRelease[]>;
  nasMountPath: () => Promise<string>;
  launcher: {
    currentVersion: string;
    stage: (release: SoftwareRelease, nasMount: string) => Promise<StagedLauncher>;
  };
  /** Omit to leave the plugin alone (e.g. Resolve isn't installed). */
  plugin?: {
    installedVersion: () => string | null;
    install: (release: SoftwareRelease, nasMount: string) => Promise<unknown>;
  };
  onStatus?: (status: UpdaterStatus) => void;
  intervalMs?: number;
  now?: () => Date;
}

const idle = (current: string | null): PackageStatus => ({
  state: "current",
  current,
  promoted: null,
});

function failure(err: unknown, current: string | null, promoted: string): PackageStatus {
  const state = err instanceof UpdateRefused ? "refused" : "error";
  const message = err instanceof Error ? err.message : String(err);
  return { state, current, promoted, message };
}

function stagedStatus(current: string, promoted: string): PackageStatus {
  if (compareVersions(promoted, current) > 0) return { state: "staged", current, promoted };
  const message = `Rolling back to ${promoted} (promoted by an admin); installs on next quit.`;
  return { state: "staged", current, promoted, rollback: true, message };
}

export class Updater {
  private readonly deps: UpdaterDeps;
  private stagedLauncher: StagedLauncher | null = null;
  private running: Promise<UpdaterStatus> | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private status: UpdaterStatus;

  constructor(deps: UpdaterDeps) {
    this.deps = deps;
    this.status = {
      checking: false,
      lastCheckedAt: null,
      launcher: idle(deps.launcher.currentVersion),
      plugin: idle(deps.plugin?.installedVersion() ?? null),
    };
  }

  get current(): UpdaterStatus {
    return structuredClone(this.status);
  }

  /** The verified launcher waiting to be swapped in on quit, if any. */
  get staged(): StagedLauncher | null {
    return this.stagedLauncher;
  }

  start(): void {
    this.stop();
    void this.checkNow();
    this.timer = setInterval(() => void this.checkNow(), this.deps.intervalMs ?? 3_600_000);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  checkNow(): Promise<UpdaterStatus> {
    this.running ??= this.check().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async check(): Promise<UpdaterStatus> {
    this.update({ checking: true });
    try {
      const releases = await this.deps.fetchSoftware();
      const find = (pkg: string) => releases.find((r) => r.package === pkg);
      const nas = await this.deps.nasMountPath();
      this.update({ launcher: await this.checkLauncher(find("launcher"), nas) });
      this.update({ plugin: await this.checkPlugin(find("resolve_plugin"), nas) });
    } catch (err) {
      const message = `Could not check for updates: ${(err as Error).message}`;
      this.update({ launcher: { ...this.status.launcher, state: "error", message } });
    } finally {
      const now = (this.deps.now ?? (() => new Date()))().toISOString();
      this.update({ checking: false, lastCheckedAt: now });
    }
    return this.current;
  }

  private async checkLauncher(release: SoftwareRelease | undefined, nas: string) {
    const current = this.deps.launcher.currentVersion;
    if (!release) return idle(current);
    const promoted = release.version;
    if (compareVersions(promoted, current) === 0) {
      this.stagedLauncher = null;
      return { state: "current" as const, current, promoted };
    }
    const staged = stagedStatus(current, promoted);
    if (this.stagedLauncher?.version === promoted) return staged;
    try {
      this.stagedLauncher = await this.deps.launcher.stage(release, nas);
      return staged;
    } catch (err) {
      return { ...failure(err, current, promoted), rollback: staged.rollback };
    }
  }

  private async checkPlugin(release: SoftwareRelease | undefined, nas: string) {
    const plugin = this.deps.plugin;
    if (!plugin)
      return { state: "skipped" as const, current: null, promoted: release?.version ?? null };
    const current = plugin.installedVersion();
    if (!release) return idle(current);
    const promoted = release.version;
    if (current && compareVersions(promoted, current) === 0) {
      return { state: "current" as const, current, promoted };
    }
    try {
      await plugin.install(release, nas);
      return { state: "installed" as const, current: promoted, promoted };
    } catch (err) {
      return failure(err, current, promoted);
    }
  }

  private update(patch: Partial<UpdaterStatus>): void {
    this.status = { ...this.status, ...patch };
    this.deps.onStatus?.(this.current);
  }
}

export function createUpdater(deps: UpdaterDeps): Updater {
  return new Updater(deps);
}
