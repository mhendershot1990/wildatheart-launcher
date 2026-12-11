// @vitest-environment node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSpoolSender } from "./spoolSender";
import { fakeServer, type RecordedCall } from "./testing";

let spool: string;
let ms = 1_700_000_000_000;

beforeEach(() => {
  spool = fs.mkdtempSync(path.join(os.tmpdir(), "copyd-spool-"));
});
afterEach(() => {
  vi.useRealTimers();
  fs.rmSync(spool, { recursive: true, force: true });
});

function spoolEvent(type: string, payload: object = {}, id = `s-${ms}`): string {
  ms += 1;
  const file = path.join(spool, `${String(ms).padStart(13, "0")}-${id}.json`);
  const envelope = {
    spool_id: id,
    type,
    occurred_at: "2026-12-10T10:00:00.000Z",
    source: "wah-copyd/0.1.0",
    payload: { jobId: "J", externalRef: "off-1", ...payload },
  };
  fs.writeFileSync(file, JSON.stringify(envelope));
  return file;
}

function writeLog(name: string, files: number): string {
  const file = path.join(spool, "..", `${path.basename(spool)}-${name}.ndjson`);
  const lines = [{ schema: "wah-transfer-log/1", jobId: "J" }];
  for (let i = 0; i < files; i += 1) lines.push({ path: `f${i}`, size: 1 } as never);
  lines.push({ summary: { files } } as never);
  fs.writeFileSync(file, lines.map((l) => JSON.stringify(l)).join("\n"));
  return file;
}

const eventsTo = (calls: RecordedCall[]) =>
  calls
    .filter((c) => c.path === "/hooks/transfer/events")
    .map((c) => (c.body as { type: string }).type);

describe("SpoolSender", () => {
  it("posts oldest first and deletes after a 2xx (duplicate counts)", async () => {
    spoolEvent("job.accepted");
    spoolEvent("job.state", { state: "running" });
    fs.writeFileSync(path.join(spool, ".000-tmp.json.tmp"), "{"); // the helper's temp file
    const results = ["processed", "duplicate"];
    const server = fakeServer(() => ({ status: 200, data: { result: results.shift() } }));
    const sender = createSpoolSender({ server, spoolDir: () => spool });
    await sender.kick();
    expect(eventsTo(server.calls)).toEqual(["job.accepted", "job.state"]);
    expect(server.calls[0].timeoutMs).toBe(5_000);
    expect(fs.readdirSync(spool).filter((n) => n.endsWith(".json"))).toEqual([]);
    expect(sender.current).toMatchObject({ state: "idle", sent: 2 });
  });

  it("keeps files and backs off while offline, then resumes", async () => {
    vi.useFakeTimers();
    const file = spoolEvent("job.state");
    let online = false;
    const server = fakeServer(() =>
      online ? { status: 200, data: { result: "processed" } } : { status: 0 },
    );
    const sender = createSpoolSender({
      server,
      spoolDir: () => spool,
      backoff: { initialMs: 1_000, maxMs: 4_000 },
    });
    await sender.kick();
    expect(sender.current.state).toBe("offline");
    expect(fs.existsSync(file)).toBe(true);
    online = true;
    await vi.advanceTimersByTimeAsync(1_000);
    expect(fs.existsSync(file)).toBe(false);
    expect(sender.current.state).toBe("idle");
  });

  it("stops on 401 without deleting", async () => {
    const file = spoolEvent("job.state");
    const server = fakeServer(() => ({ status: 401 }));
    const sender = createSpoolSender({ server, spoolDir: () => spool });
    await sender.kick();
    sender.stop();
    expect(fs.existsSync(file)).toBe(true);
  });
});

describe("SpoolSender stopped", () => {
  it("sends nothing after stop(), even when kicked, until start()", async () => {
    const file = spoolEvent("job.state");
    const server = fakeServer(() => ({ status: 200, data: { result: "processed" } }));
    const sender = createSpoolSender({ server, spoolDir: () => spool });
    sender.stop();
    await sender.kick();
    expect(server.calls).toHaveLength(0);
    expect(fs.existsSync(file)).toBe(true);
    sender.start();
    await sender.kick();
    expect(fs.existsSync(file)).toBe(false);
    sender.stop();
  });
});

describe("SpoolSender failures", () => {
  it("quarantines a 422 so later events still go", async () => {
    const bad = spoolEvent("job.weird");
    spoolEvent("job.state");
    const server = fakeServer((c) =>
      (c.body as { type: string }).type === "job.weird"
        ? { status: 422, data: { error: { code: "validation_failed", message: "type" } } }
        : { status: 200, data: { result: "processed" } },
    );
    const sender = createSpoolSender({ server, spoolDir: () => spool });
    await sender.kick();
    const rejected = path.join(spool, "rejected", path.basename(bad));
    expect(fs.existsSync(rejected)).toBe(true);
    expect(fs.readFileSync(`${rejected}.reason.txt`, "utf8")).toContain("422 validation_failed");
    expect(sender.current).toMatchObject({ sent: 1, rejected: 1 });
  });
});

describe("SpoolSender uploads", () => {
  it("uploads the transfer log in pages before deleting job.completed", async () => {
    const log = writeLog("log", 3);
    const file = spoolEvent("job.completed", { state: "completed", transferLogPath: log });
    const server = fakeServer((c) =>
      c.path.endsWith("/transfer-log")
        ? { status: 200, data: { result: "stored" } }
        : { status: 200, data: { result: "processed" } },
    );
    const sender = createSpoolSender({ server, spoolDir: () => spool });
    await sender.kick();
    const pages = server.calls.filter((c) => c.path === "/api/v1/offloads/off-1/transfer-log");
    expect(pages).toHaveLength(1);
    expect(pages[0].body).toMatchObject({ job_id: "J", page: 1 });
    expect((pages[0].body as { lines: unknown[] }).lines).toHaveLength(5);
    expect(fs.existsSync(file)).toBe(false);
    fs.rmSync(log);
  });

  it("keeps job.completed when the upload fails transiently, and regenerates a missing log", async () => {
    const file = spoolEvent("job.completed", { state: "failed", transferLogError: "disk full" });
    const log = writeLog("regen", 1);
    const regenerateTransferLog = vi.fn(async () => log);
    let uploadStatus = 503;
    const server = fakeServer((c) =>
      c.path.endsWith("/transfer-log")
        ? { status: uploadStatus, data: { result: "reconciled" } }
        : { status: 200, data: { result: "duplicate" } },
    );
    const sender = createSpoolSender({ server, spoolDir: () => spool, regenerateTransferLog });
    await sender.kick();
    expect(fs.existsSync(file)).toBe(true);
    expect(sender.current.state).toBe("offline");
    uploadStatus = 200;
    await sender.kick();
    expect(fs.existsSync(file)).toBe(false);
    expect(regenerateTransferLog).toHaveBeenCalledWith("J");
    fs.rmSync(log);
  });

  it("uploads clip metadata for metadata.ready, skips unmatched events", async () => {
    const meta = writeLog("meta", 1);
    spoolEvent("metadata.ready", { metadataPath: meta });
    spoolEvent("job.completed", { externalRef: "elsewhere", transferLogPath: "/nope" });
    const server = fakeServer((c) => {
      if (c.path.endsWith("/clip-metadata")) return { status: 200, data: { result: "completed" } };
      const ref = (c.body as { payload: { externalRef: string } }).payload.externalRef;
      return {
        status: 200,
        data: { result: ref === "elsewhere" ? "stored_unmatched" : "processed" },
      };
    });
    const sender = createSpoolSender({ server, spoolDir: () => spool });
    await sender.kick();
    const uploads = server.calls.filter((c) => !c.path.startsWith("/hooks"));
    expect(uploads.map((c) => c.path)).toEqual(["/api/v1/offloads/off-1/clip-metadata"]);
    expect(uploads[0].body).not.toHaveProperty("job_id");
    expect(sender.current.sent).toBe(2);
    fs.rmSync(meta);
  });
});

describe("SpoolSender hold", () => {
  it("hold() waits for the running drain and defers new ones", async () => {
    spoolEvent("job.state");
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => (release = r));
    const order: string[] = [];
    const server = fakeServer(async () => {
      await gate;
      order.push("posted");
      return { status: 200, data: { result: "processed" } };
    });
    const sender = createSpoolSender({ server, spoolDir: () => spool });
    const drain = sender.kick();
    const held = sender.hold(async () => {
      order.push("held");
      spoolEvent("job.completed", { state: "completed", transferLogPath: "/missing" });
      await sender.kick(); // ignored while held
      expect(server.calls).toHaveLength(1);
    });
    release();
    await drain;
    await held;
    expect(order.slice(0, 2)).toEqual(["posted", "held"]); // then the release drains again
  });
});
