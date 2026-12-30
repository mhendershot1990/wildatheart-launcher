// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import type { SoftwareRelease } from "./nas";
import { createUpdater, type UpdaterDeps } from "./updater";
import { UpdateRefused } from "./verify";

const release = (pkg: string, version: string) =>
  ({ package: pkg, version, nas_relative_path: `x/${version}.zip` }) as SoftwareRelease;

function deps(releases: SoftwareRelease[], overrides: Partial<UpdaterDeps> = {}) {
  const stage = vi.fn(async (r: SoftwareRelease) => ({
    version: r.version,
    stagedApp: "/s/X.app",
    script: "/s/swap.sh",
  }));
  const install = vi.fn(async () => undefined);
  const d: UpdaterDeps = {
    fetchSoftware: vi.fn(async () => releases),
    nasMountPath: async () => "/Volumes/WAH-RAID",
    launcher: { currentVersion: "0.1.0", stage },
    plugin: { installedVersion: () => "0.1.0", install },
    now: () => new Date("2026-12-10T12:00:00Z"),
    ...overrides,
  };
  return { d, stage, install };
}

describe("Updater", () => {
  it("stages a different promoted launcher once and installs the plugin", async () => {
    const { d, stage, install } = deps([
      release("launcher", "0.2.0"),
      release("resolve_plugin", "0.3.0"),
    ]);
    const updater = createUpdater(d);
    const status = await updater.checkNow();
    expect(stage).toHaveBeenCalledWith(
      expect.objectContaining({ version: "0.2.0" }),
      "/Volumes/WAH-RAID",
    );
    expect(install).toHaveBeenCalledOnce();
    expect(status).toMatchObject({
      checking: false,
      lastCheckedAt: "2026-12-10T12:00:00.000Z",
      launcher: { state: "staged", current: "0.1.0", promoted: "0.2.0" },
      plugin: { state: "installed", current: "0.3.0" },
    });
    expect(updater.staged?.version).toBe("0.2.0");
    await updater.checkNow();
    expect(stage).toHaveBeenCalledOnce();
  });

  it("stays put when the promoted versions are installed", async () => {
    const { d, stage, install } = deps([
      release("launcher", "0.1.0"),
      release("resolve_plugin", "0.1.0"),
    ]);
    const status = await createUpdater(d).checkNow();
    expect(stage).not.toHaveBeenCalled();
    expect(install).not.toHaveBeenCalled();
    expect(status.launcher.state).toBe("current");
  });

  it("rolls back when an older build is promoted (dev-docs/07 rollback)", async () => {
    const { d, stage } = deps([release("launcher", "0.0.9")]);
    const status = await createUpdater(d).checkNow();
    expect(stage).toHaveBeenCalledOnce();
    expect(status.launcher).toMatchObject({ state: "staged", rollback: true });
    expect(status.launcher.message).toContain("Rolling back to 0.0.9");
  });

  it("doesn't flag an upgrade as a rollback", async () => {
    const { d } = deps([release("launcher", "0.2.0")]);
    const status = await createUpdater(d).checkNow();
    expect(status.launcher.rollback).toBeUndefined();
  });

  it("reports a refusal without staging", async () => {
    const { d } = deps([release("launcher", "0.2.0")]);
    d.launcher.stage = async () => {
      throw new UpdateRefused("Checksum mismatch");
    };
    const updater = createUpdater(d);
    const status = await updater.checkNow();
    expect(status.launcher).toMatchObject({ state: "refused", message: "Checksum mismatch" });
    expect(updater.staged).toBeNull();
  });

  it("reports a failed check and runs checks one at a time", async () => {
    const { d } = deps([]);
    d.fetchSoftware = vi.fn(async () => {
      throw new Error("offline");
    });
    const updater = createUpdater(d);
    const [a, b] = await Promise.all([updater.checkNow(), updater.checkNow()]);
    expect(d.fetchSoftware).toHaveBeenCalledOnce();
    expect(a).toEqual(b);
    expect(a.launcher.state).toBe("error");
  });

  it("checks at start and hourly", async () => {
    vi.useFakeTimers();
    const { d } = deps([]);
    const updater = createUpdater(d);
    updater.start();
    await vi.advanceTimersByTimeAsync(3_600_000);
    updater.stop();
    expect(d.fetchSoftware).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });
});
