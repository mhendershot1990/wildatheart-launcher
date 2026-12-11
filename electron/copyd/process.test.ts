// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { copydCandidates, locateCopyd } from "./locate";
import { CopydProcess, type CopydState } from "./process";
import { CopydRequestError } from "./rpc";
import { FakeChild, flush } from "./testing";

function setup(options: Partial<ConstructorParameters<typeof CopydProcess>[0]> = {}) {
  const children: FakeChild[] = [];
  const spawn = vi.fn(() => {
    const child = new FakeChild();
    children.push(child);
    return child;
  });
  const proc = new CopydProcess({ binaryPath: "/bin/wah-copyd", spawn, ...options });
  const states: CopydState[] = [];
  proc.on("state", (s: CopydState) => states.push(s));
  return { proc, children, spawn, states };
}

async function started() {
  const ctx = setup({ backoff: { initialMs: 100, maxMs: 400, resetAfterMs: 60_000 } });
  const ready = ctx.proc.start();
  ctx.children[0].ready();
  await ready;
  return ctx;
}

afterEach(() => {
  vi.useRealTimers();
});

describe("CopydProcess", () => {
  it("resolves start with the ready line", async () => {
    const { proc, spawn, states } = await started();
    expect(spawn).toHaveBeenCalledWith("/bin/wah-copyd", []);
    expect(proc.state).toBe("ready");
    expect(proc.info?.protocol).toBe("wah-copyd/1");
    expect(states).toEqual(["starting", "ready"]);
  });

  it("rejects start on a fatal line", async () => {
    const { proc, children } = setup();
    const ready = proc.start();
    children[0].send({ event: "fatal", message: "cannot open state" });
    await expect(ready).rejects.toThrow("cannot open state");
  });

  it("stays down on a store newer than the helper (a rollback), keeping the code", async () => {
    vi.useFakeTimers();
    const { proc, children } = setup({ backoff: { initialMs: 100, maxMs: 400, resetAfterMs: 1 } });
    const ready = proc.start();
    children[0].send({
      event: "fatal",
      code: "store_newer_than_helper",
      message: "store needs reader level 2; this helper reads level 1",
    });
    await expect(ready).rejects.toMatchObject({ code: "store_newer_than_helper" });
    children[0].exit(1);
    expect(proc.state).toBe("failed");
    vi.advanceTimersByTime(10_000);
    expect(children).toHaveLength(1);
  });

  it("restarts after a fatal that a restart can fix", async () => {
    vi.useFakeTimers();
    const { proc, children } = setup({ backoff: { initialMs: 100, maxMs: 400, resetAfterMs: 1 } });
    const ready = proc.start();
    children[0].send({ event: "fatal", code: "startup_failed", message: "disk busy" });
    await expect(ready).rejects.toMatchObject({ code: "startup_failed" });
    children[0].exit(1);
    expect(proc.state).toBe("restarting");
    vi.advanceTimersByTime(100);
    expect(children).toHaveLength(2);
  });

  it("correlates responses by id and surfaces helper errors", async () => {
    const { proc, children } = await started();
    const child = children[0];
    const first = proc.request("status");
    const second = proc.request("job", { jobId: "J" });
    await flush();
    expect(child.requests.map((r) => r.cmd)).toEqual(["status", "job"]);
    const [a, b] = child.requests;
    child.send({ id: b.id, ok: false, error: { code: "not_found", message: "job J" } });
    child.reply(a.id, { queue: [] });
    await expect(first).resolves.toEqual({ queue: [] });
    await expect(second).rejects.toMatchObject({ code: "not_found", message: "job J" });
  });

  it("forwards unsolicited events", async () => {
    const { proc, children } = await started();
    const events: unknown[] = [];
    proc.on("event", (e) => events.push(e));
    children[0].send({ event: "progress", jobId: "J", bytesDone: 5 });
    children[0].stdout.write("not json\n");
    await flush();
    expect(events).toEqual([{ event: "progress", jobId: "J", bytesDone: 5 }]);
  });
});

describe("CopydProcess lifecycle", () => {
  it("times out a request", async () => {
    vi.useFakeTimers();
    const { proc } = await started();
    const pending = proc.request("status", {}, 1_000);
    vi.advanceTimersByTime(1_001);
    await expect(pending).rejects.toMatchObject({ code: "timeout" });
  });

  it("refuses requests while not running", async () => {
    const { proc } = setup();
    await expect(proc.request("status")).rejects.toBeInstanceOf(CopydRequestError);
  });

  it("fails in-flight requests and restarts with backoff after a crash", async () => {
    vi.useFakeTimers();
    const { proc, children, states } = await started();
    const pending = proc.request("scan", { source: "/Volumes/A001" });
    children[0].exit(null, "SIGSEGV");
    await expect(pending).rejects.toMatchObject({ code: "helper_exited" });
    expect(proc.state).toBe("restarting");
    vi.advanceTimersByTime(99);
    expect(children).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(children).toHaveLength(2);
    children[1].exit(1); // crashes again straight away: the delay doubles
    vi.advanceTimersByTime(199);
    expect(children).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(children).toHaveLength(3);
    children[2].ready();
    await vi.runOnlyPendingTimersAsync();
    expect(proc.state).toBe("ready");
    expect(states).toContain("restarting");
  });

  it("stops cleanly: shutdown command, stdin closed, no restart", async () => {
    const { proc, children } = await started();
    const child = children[0];
    child.on("request", (r: { cmd: string }) => {
      if (r.cmd === "shutdown") setImmediate(() => child.exit(0));
    });
    await proc.stop();
    expect(child.requests.at(-1)?.cmd).toBe("shutdown");
    expect(child.stdin.writableEnded).toBe(true);
    expect(child.killed).toEqual([]);
    expect(proc.state).toBe("stopped");
    expect(children).toHaveLength(1);
  });

  it("escalates to SIGTERM then SIGKILL when the helper hangs", async () => {
    vi.useFakeTimers();
    const ctx = setup({ stopTimeoutMs: 1_000 });
    const ready = ctx.proc.start();
    ctx.children[0].ready();
    await vi.runOnlyPendingTimersAsync().catch(() => undefined);
    await ready;
    const child = ctx.children[0];
    const stopping = ctx.proc.stop();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(child.killed).toEqual(["SIGTERM"]);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(child.killed).toEqual(["SIGTERM", "SIGKILL"]);
    child.exit(null, "SIGKILL");
    await stopping;
    expect(ctx.proc.state).toBe("stopped");
  });
});

describe("locateCopyd", () => {
  const base = { resourcesPath: "/App.app/Contents/Resources", appPath: "/dev/launcher" };

  it("uses Resources/bin when packaged", () => {
    const found = locateCopyd({ ...base, isPackaged: true, env: {}, isExecutable: () => true });
    expect(found).toBe("/App.app/Contents/Resources/bin/wah-copyd");
  });

  it("prefers WAH_COPYD_PATH, falls back when it isn't executable", () => {
    const env = { WAH_COPYD_PATH: "/tmp/wah-copyd" };
    const input = { ...base, isPackaged: false, env };
    expect(copydCandidates(input)).toEqual([
      "/tmp/wah-copyd",
      "/dev/launcher/bin/wah-copyd",
      "/copy-manager/.build/release/wah-copyd",
    ]);
    expect(locateCopyd({ ...input, isExecutable: (f) => f.startsWith("/tmp") })).toBe(
      "/tmp/wah-copyd",
    );
    expect(locateCopyd({ ...input, isExecutable: (f) => f.startsWith("/dev") })).toBe(
      "/dev/launcher/bin/wah-copyd",
    );
    expect(locateCopyd({ ...input, isExecutable: () => false })).toBeNull();
  });

  it("finds a release build in a sibling copy-manager checkout in development", () => {
    const input = { ...base, appPath: "/src/wildatheart/launcher", isPackaged: false, env: {} };
    const sibling = "/src/copy-manager/.build/release/wah-copyd";
    expect(locateCopyd({ ...input, isExecutable: (f) => f === sibling })).toBe(sibling);
    // Never in the packaged app.
    expect(copydCandidates({ ...input, isPackaged: true })).not.toContain(sibling);
  });
});
