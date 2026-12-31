// @vitest-environment node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { CopydProcess } from "./process";
import { createCopydService } from "./service";
import { FakeChild, fakeServer, flush } from "./testing";

let spool = "";
afterEach(() => {
  if (spool) fs.rmSync(spool, { recursive: true, force: true });
});

function build() {
  const children: FakeChild[] = [];
  const proc = new CopydProcess({
    binaryPath: "/bin/wah-copyd",
    spawn: () => {
      const child = new FakeChild();
      children.push(child);
      return child;
    },
  });
  const hookServer = fakeServer(() => ({ status: 200, data: { result: "processed" } }));
  const service = createCopydService({
    process: proc,
    server: fakeServer(() => ({ status: 200 })),
    hookServer,
    planDir: os.tmpdir(),
  });
  return { service, children, hookServer };
}

describe("createCopydService", () => {
  it("refuses a helper that speaks another protocol", async () => {
    const { service, children } = build();
    const started = service.start();
    children[0].on("request", (r: { cmd: string }) => {
      if (r.cmd === "shutdown") setImmediate(() => children[0].exit(0));
    });
    children[0].ready({ protocol: "wah-copyd/2" });
    await expect(started).rejects.toThrow("wah-copyd/2");
    expect(service.status().helper).toBe("stopped");
  });

  it("drains the helper's spool on start and on new events", async () => {
    spool = fs.mkdtempSync(path.join(os.tmpdir(), "copyd-svc-"));
    const { service, children, hookServer } = build();
    const started = service.start();
    children[0].ready({ spool });
    await started;
    expect(service.status()).toMatchObject({ helper: "ready", spool, version: "0.1.0" });

    const envelope = {
      spool_id: "s1",
      type: "job.state",
      occurred_at: "t",
      source: "x",
      payload: { externalRef: "job-1" },
    };
    fs.writeFileSync(path.join(spool, "0000000000001-s1.json"), JSON.stringify(envelope));
    const events: string[] = [];
    service.onEvent((e) => events.push(e.event));
    children[0].send({ event: "jobState", jobId: "J", state: "running" });
    await flush();
    await service.sender.kick();
    expect(events).toEqual(["jobState"]);
    expect(hookServer.calls.map((c) => c.path)).toEqual(["/hooks/transfer/events"]);
    service.sender.stop();
  });
});
