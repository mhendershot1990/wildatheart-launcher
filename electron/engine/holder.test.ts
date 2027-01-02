// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import type { CopydEvent, CopydStatus } from "../../shared/copyd";
import { CopydProcess } from "../copyd/process";
import { createCopydService } from "../copyd/service";
import { FakeChild, flush } from "../copyd/testing";
import { EngineHolder, FAILED } from "./holder";

// The holder's lifecycle, against the real service driving a fake wah-copyd child.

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
    return createCopydService(proc);
  });
  const engine = new EngineHolder({
    create,
    onEvent: (e) => events.push(e),
    onStatus: (s) => statuses.push(s),
  });
  return { engine, children, events, statuses, create };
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
    expect(service.state).toBe("ready");
    expect(engine.status()).toMatchObject({
      helper: "ready",
      error: null,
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
    children[0].send({ event: "progress", jobId: "j1", bytesDone: 5 });
    await flush();
    expect(events.find((e) => e.event === "progress")).toMatchObject({ jobId: "j1", bytesDone: 5 });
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
