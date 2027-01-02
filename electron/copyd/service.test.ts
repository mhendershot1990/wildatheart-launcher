// @vitest-environment node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { CopydProcess } from "./process";
import { createCopydService } from "./service";
import { FakeChild } from "./testing";

function start(ready: object) {
  const child = new FakeChild();
  child.on("request", (r: { cmd: string }) => {
    if (r.cmd === "shutdown") setImmediate(() => child.exit(0));
  });
  const service = createCopydService(
    new CopydProcess({ binaryPath: "/bin/wah-copyd", spawn: () => child }),
  );
  const started = service.start();
  child.ready(ready);
  return { service, started };
}

it("refuses a helper that speaks another protocol", async () => {
  const { service, started } = start({ protocol: "wah-copyd/2" });
  await expect(started).rejects.toThrow("wah-copyd/2");
  expect(service.state).toBe("stopped");
});

it("clears the event files nobody reads", async () => {
  const spool = fs.mkdtempSync(path.join(os.tmpdir(), "copyd-svc-"));
  fs.writeFileSync(path.join(spool, "0000000000001-s1.json"), "{}");
  fs.writeFileSync(path.join(spool, "notes.txt"), "");
  const { service, started } = start({ spool });
  await started;
  expect(fs.readdirSync(spool)).toEqual(["notes.txt"]);
  await service.stop();
  fs.rmSync(spool, { recursive: true });
});
