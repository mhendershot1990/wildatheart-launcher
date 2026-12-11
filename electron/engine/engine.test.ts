// @vitest-environment node
import os from "node:os";
import { describe, expect, it, vi } from "vitest";
import type { CopydEvent, CopydStatus } from "../../shared/copyd";
import { CopydProcess } from "../copyd/process";
import { createCopydService } from "../copyd/service";
import { FakeChild, fakeServer, flush } from "../copyd/testing";
import { engineHandlers, type HandlerDeps } from "./handlers";
import { EngineHolder, FAILED } from "./holder";

// The copy-engine IPC layer: the holder's lifecycle and the copyd:* handler table, against the
// real service driving a fake wah-copyd child.

function setup(opts: { missing?: number } = {}) {
  const children: FakeChild[] = [];
  let missing = opts.missing ?? 0;
  const events: CopydEvent[] = [];
  const statuses: CopydStatus[] = [];
  const create = vi.fn(() => {
    if (missing > 0) {
      missing -= 1;
      throw new Error("wah-copyd not found (looked in /nope)");
    }
    const proc = new CopydProcess({
      binaryPath: "/bin/wah-copyd",
      spawn: () => {
        const child = new FakeChild();
        children.push(child);
        // Answer every command with its name, so tests can see what reached the helper.
        child.on("request", (r: { id: number; cmd: string; params: object }) => {
          if (r.cmd === "shutdown") setImmediate(() => child.exit(0));
          else child.reply(r.id, { cmd: r.cmd, params: r.params, jobs: [] });
        });
        setImmediate(() => child.ready());
        return child;
      },
    });
    const ok = () => ({ status: 200, data: {} });
    return createCopydService({
      process: proc,
      server: fakeServer(ok),
      hookServer: fakeServer(ok),
      planDir: os.tmpdir(),
    });
  });
  const engine = new EngineHolder({
    create,
    onEvent: (e) => events.push(e),
    onStatus: (s) => statuses.push(s),
  });
  const agentKey = { save: vi.fn(), has: vi.fn(() => true) };
  const updater = {
    status: () => null,
    check: async () => null,
    relaunch: async () => ({ ok: false, reason: "dev" }),
  };
  const getOffload = vi.fn(async () => {
    throw new Error("not used here");
  });
  const deps: HandlerDeps = { engine, agentKey, updater, getOffload };
  const handlers = engineHandlers(deps) as Record<string, (...a: unknown[]) => Promise<unknown>>;
  return { engine, handlers, children, events, statuses, create, agentKey };
}

describe("EngineHolder", () => {
  it("reports a missing helper as unavailable, then starts it on the next call", async () => {
    const { engine, create, statuses } = setup({ missing: 1 });
    await expect(engine.get()).rejects.toThrow("wah-copyd not found");
    expect(engine.status()).toMatchObject({
      helper: "unavailable",
      error: expect.stringMatching(/not found/),
    });
    expect(statuses.at(-1)?.helper).toBe("unavailable");

    const service = await engine.get();
    expect(service.status().helper).toBe("ready");
    expect(engine.status()).toMatchObject({
      helper: "ready",
      error: null,
      protocol: "wah-copyd/1",
    });
    expect(create).toHaveBeenCalledTimes(2);
    await engine.stop();
  });

  it("starts the helper once for concurrent callers", async () => {
    const { engine, children } = setup();
    const [a, b] = await Promise.all([engine.get(), engine.get()]);
    expect(a).toBe(b);
    expect(children).toHaveLength(1);
    await engine.stop();
  });

  it("forwards helper events", async () => {
    const { engine, children, events } = setup();
    await engine.get();
    children[0].send({ event: "progress", jobId: "j1", bytesDone: 5, externalRef: "o-1" });
    await flush();
    expect(events.find((e) => e.event === "progress")).toMatchObject({ jobId: "j1", bytesDone: 5 });
    await engine.stop();
  });

  it("holds the spool sender across a helper restart until resumed", async () => {
    const { engine } = setup();
    await engine.get();
    engine.pauseSender();
    expect(engine.status().sender.state).toBe("stopped");
    await engine.stop();
    await engine.get(); // restarts the service, which would restart the sender
    expect(engine.status().sender.state).toBe("stopped");
    engine.resumeSender();
    expect(engine.status().sender.state).not.toBe("stopped");
    await engine.stop();
  });

  it("won't restart a helper stopped by a permanent fatal", async () => {
    const { engine, children } = setup();
    await engine.get();
    children[0].send({ event: "fatal", code: "store_newer_than_helper", message: "old" });
    await flush();
    children[0].exit(3);
    await flush();
    expect(engine.status()).toMatchObject({ helper: "failed", error: FAILED });
    await expect(engine.get()).rejects.toThrow(FAILED);
    expect(children).toHaveLength(1);
  });
});

describe("copyd IPC handlers", () => {
  it("maps pause/resume/jobs onto helper commands", async () => {
    const { engine, handlers, children } = setup();
    await handlers["copyd:pause"]("j1");
    await handlers["copyd:resume"]("j1");
    expect(await handlers["copyd:jobs"](10)).toEqual([]);
    const cmds = children[0].requests.map((r) => [r.cmd, r.params]);
    expect(cmds).toEqual([
      ["pause", { jobId: "j1" }],
      ["resume", { jobId: "j1" }],
      ["jobs", { limit: 10 }],
    ]);
    await engine.stop();
  });

  it("scans through the helper, keeps the manifest path, and rejects an empty source", async () => {
    const { engine, handlers, children } = setup();
    await expect(handlers["copyd:scan"]("")).rejects.toThrow("A source folder is required");
    const summary = await handlers["copyd:scan"]("/Volumes/A001");
    expect(children[0].requests.at(-1)).toMatchObject({
      cmd: "scan",
      params: { source: "/Volumes/A001" },
    });
    expect(summary).toHaveProperty("scanId");
    expect(summary).not.toHaveProperty("manifestPath");
    await engine.stop();
  });

  it("answers status without starting anything", () => {
    const { handlers, create } = setup();
    expect(handlers["copyd:status"]()).toMatchObject({ helper: "unavailable" });
    expect(create).not.toHaveBeenCalled();
  });

  it("stores the agent key and never returns it", async () => {
    const { handlers, agentKey } = setup();
    expect(await handlers["copyd:set-agent-key"]("wah_abc")).toBeUndefined();
    expect(agentKey.save).toHaveBeenCalledWith("wah_abc");
    expect(await handlers["copyd:has-agent-key"]()).toBe(true);
  });

  it("answers the updater channels in dev", async () => {
    const { handlers } = setup();
    expect(await handlers["updater:status"]()).toBeNull();
    expect(await handlers["updater:relaunch"]()).toEqual({ ok: false, reason: "dev" });
  });
});
