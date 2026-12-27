// @vitest-environment node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { logPages, manifestPages, readNdjson } from "./ndjson";
import { createOffloadFlow } from "./offload";
import {
  commitOut,
  copyJob,
  destination,
  fakeServer,
  offloadOut,
  type RecordedCall,
} from "./testing";

let dir: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "copyd-offload-"));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

function writeNdjson(name: string, lines: object[]): string {
  const file = path.join(dir, name);
  fs.writeFileSync(file, lines.map((l) => JSON.stringify(l)).join("\n") + "\n");
  return file;
}

async function collect<T>(gen: AsyncIterable<T>): Promise<T[]> {
  const out: T[] = [];
  for await (const item of gen) out.push(item);
  return out;
}

describe("ndjson paging", () => {
  it("keeps header on the first page and the summary on the last", async () => {
    const file = writeNdjson("log.ndjson", [
      { schema: "wah-transfer-log/1" },
      ...[1, 2, 3, 4].map((n) => ({ path: `f${n}`, size: n })),
      { summary: { files: 4 } },
    ]);
    const pages = await collect(logPages(readNdjson(file), { maxLines: 2 }));
    expect(pages.map((p) => p.length)).toEqual([3, 3]);
    expect(pages[0][0]).toHaveProperty("schema");
    expect(pages[1][2]).toHaveProperty("summary");
  });

  it("strips header/summary and extra keys from manifest pages", async () => {
    const file = writeNdjson("m.ndjson", [
      { schema: "wah-manifest/1", root: "/Volumes/A001" },
      { path: "a.R3D", size: 10, mtime: "2026-01-01T00:00:00.000Z", kind: "video", clip: "A" },
      { path: "b.RMD", size: 1, kind: "sidecar" },
      { path: "c.WAV", size: 2 },
      { summary: { files: 3 } },
    ]);
    const pages = await collect(manifestPages(readNdjson(file), 2));
    expect(pages).toEqual([
      [
        { path: "a.R3D", size: 10, mtime: "2026-01-01T00:00:00.000Z" },
        { path: "b.RMD", size: 1 },
      ],
      [{ path: "c.WAV", size: 2 }],
    ]);
  });
});

const HAND = copyJob({
  destinations: [
    destination("NAS", "/Volumes/NAS/WAH-7"),
    destination("Shuttle 1", "/Volumes/SHUTTLE1/WAH-7"),
    destination("Shuttle 1", "/Volumes/SHUTTLE1/WAH-7-retry", 2),
  ],
});
const AUDIO = copyJob({
  uuid: "cj-2",
  workflow: "w-1",
  label: "Sound",
  copyd_options: { verifyMode: "none", hashAlgos: ["xxh64", "md5"] },
});
const OFFLOAD = offloadOut({ jobs: [HAND, AUDIO] });
const COMMIT = commitOut(OFFLOAD, 2);

const skip = (path: string) => ({
  path,
  clip: null,
  action: "skip",
  asset_type: null,
  targets: {},
});
const GRAPHICS = {
  "/Volumes/NAS/WAH-7": "GFX/a.png",
  "/Volumes/SHUTTLE1/WAH-7-retry": "NAS/GFX/a.png",
};
const PLANS: Record<string, object[][]> = {
  "cj-1": [
    [
      { ...skip("Old/a.png"), action: "copy", asset_type: "graphics", targets: GRAPHICS },
      skip("b.wav"),
    ],
    [{ ...skip("big.mov"), action: "in_place", asset_type: "ocf" }],
  ],
  "cj-2": [
    [
      skip("Old/a.png"),
      {
        ...skip("b.wav"),
        action: "copy",
        asset_type: "audio",
        targets: { "/Volumes/NAS/WAH-7": "Audio/b.wav" },
      },
    ],
    [skip("big.mov")],
  ],
};

function planServer(
  extra: (call: RecordedCall) => { status: number; data?: unknown } | null = () => null,
) {
  return fakeServer((call) => {
    const handled = extra(call);
    if (handled) return handled;
    const plan = call.path.match(/copy-jobs\/(.+)\/plan$/);
    if (plan) {
      const page = Number(call.query?.page);
      return { status: 200, data: { page, pages: 2, lines: PLANS[plan[1]][page - 1] } };
    }
    if (call.path.endsWith("/cancel")) return { status: 200, data: {} };
    return { status: 404 };
  });
}

type Params = Record<string, unknown>;

function fakeCopyd(handler: (cmd: string, params: Params) => unknown) {
  const calls: Array<{ cmd: string; params: Params }> = [];
  return {
    calls,
    request: vi.fn(async (cmd: string, params: Params = {}) => {
      calls.push({ cmd, params });
      if (cmd === "startJob") {
        // the helper reads the plan during startJob: capture it before the flow deletes it
        const text = fs.readFileSync(String(params.planPath), "utf8").trim();
        params.planLines = text.split("\n").map((line) => JSON.parse(line) as unknown);
      }
      return handler(cmd, params);
    }) as never,
  };
}

const flowWith = (copyd: ReturnType<typeof fakeCopyd>, server = planServer(), hold?: never) =>
  createOffloadFlow({ copyd, server, planDir: dir, newKey: () => "k", holdUploads: hold });

describe("starting an offload", () => {
  it("starts one wah-copyd job per copy job, with its own plan, options and destinations", async () => {
    const copyd = fakeCopyd((_cmd, p) => ({ jobId: `${p.externalRef}-${p.mode}` }));
    const started = await flowWith(copyd).start(COMMIT);

    const [hand, index, audio] = copyd.calls.map((c) => c.params);
    expect(hand).toMatchObject({
      source: "/Volumes/A001",
      destinations: ["/Volumes/NAS/WAH-7", "/Volumes/SHUTTLE1/WAH-7-retry"],
      label: "A001",
      mode: "offload",
      externalRef: "cj-1",
      verifyMode: "paranoid",
      hashAlgos: ["xxh64"],
    });
    // Its own path per destination.
    expect(hand.planLines).toEqual([
      { path: "Old/a.png", action: "copy", targets: GRAPHICS, assetType: "graphics" },
      { path: "b.wav", action: "skip" },
      { path: "big.mov", action: "in_place", assetType: "ocf" },
    ]);
    expect(index).toMatchObject({ mode: "index", destinations: [], externalRef: "cj-1" });
    expect(audio).toMatchObject({
      label: "A001 Sound",
      externalRef: "cj-2",
      verifyMode: "none",
      hashAlgos: ["xxh64", "md5"],
    });
    expect(started.jobs.map((j) => [j.copyJob?.jobId, j.indexJob?.jobId])).toEqual([
      ["cj-1-offload", "cj-1-index"],
      ["cj-2-offload", undefined],
    ]);
    expect(fs.readdirSync(dir)).toEqual([]); // the plan files are gone
  });

  it("cancels only the copy job that can't start, and starts the others", async () => {
    const server = planServer();
    const copyd = fakeCopyd((_cmd, p) => {
      if (p.externalRef === "cj-1") throw new Error("drive is full");
      return { jobId: "J" };
    });
    const started = await flowWith(copyd, server).start(COMMIT);
    expect(started.jobs[0]).toMatchObject({ copyJobUuid: "cj-1", error: "drive is full" });
    expect(started.jobs[1].copyJob?.jobId).toBe("J");
    const cancels = server.calls.filter((c) => c.path.endsWith("/cancel"));
    expect(cancels.map((c) => c.path)).toEqual(["/api/v1/copy-jobs/cj-1/cancel"]);
  });

  it("fails when no job could start", async () => {
    const copyd = fakeCopyd(() => {
      throw new Error("source folder missing");
    });
    await expect(flowWith(copyd).start(COMMIT)).rejects.toThrow("source folder missing");
  });

  it("asks wah-copyd to overwrite only when told to, never for the in-place job", async () => {
    const copyd = fakeCopyd(() => ({ jobId: "J" }));
    await flowWith(copyd).start(COMMIT);
    expect(copyd.calls[0].params).not.toHaveProperty("overwrite");
    copyd.calls.length = 0;
    await flowWith(copyd).start(COMMIT, true);
    expect(copyd.calls[0].params).toMatchObject({ mode: "offload", overwrite: true });
    expect(copyd.calls[1].params).not.toHaveProperty("overwrite");
  });
});

describe("retry and cancel", () => {
  const refused = { status: 409, data: { error: { code: "not_retryable", message: "" } } };

  it("retries in the helper, then opens a new attempt, with uploads held", async () => {
    const server = planServer((call) =>
      call.path.endsWith("/retry") ? { status: 200, data: HAND } : null,
    );
    const copyd = fakeCopyd(() => ({ jobId: "J", state: "running" }));
    const hold = vi.fn((fn: () => Promise<unknown>) => fn());
    await flowWith(copyd, server, hold as never).retry("cj-1", "J", "Shuttle 1");
    expect(hold).toHaveBeenCalledOnce();
    expect(copyd.calls).toEqual([{ cmd: "retry", params: { jobId: "J" } }]);
    expect(server.calls[0]).toMatchObject({
      path: "/api/v1/copy-jobs/cj-1/retry",
      body: { destination_label: "Shuttle 1" },
      idempotencyKey: "k",
    });
  });

  it.each([
    ["completed", true],
    ["canceled", false],
  ])("not_retryable on a job that is %s", async (status, fine) => {
    const server = planServer((call) =>
      call.path.endsWith("/retry") ? refused : { status: 200, data: { ...HAND, status } },
    );
    const retried = flowWith(
      fakeCopyd(() => ({ jobId: "J" })),
      server,
    ).retry("cj-1", "J");
    if (fine) expect((await retried).copyJob.status).toBe("completed");
    else await expect(retried).rejects.toMatchObject({ code: "not_retryable" });
  });

  it("cancel skips unknown jobs and tolerates an already-cancelled offload", async () => {
    const server = planServer(() => ({ status: 409, data: { error: { code: "x", message: "" } } }));
    const copyd = fakeCopyd(() => {
      throw Object.assign(new Error("job J"), { code: "not_found" });
    });
    await expect(flowWith(copyd, server).cancel("off-1", ["J"])).resolves.toBeUndefined();
  });

  it("withdraws all of a new offload, but only the jobs added to an existing one", async () => {
    const server = planServer();
    const flow = flowWith(
      fakeCopyd(() => ({})),
      server,
    );
    await flow.withdraw(COMMIT, false);
    await flow.withdraw(commitOut(offloadOut({ jobs: [AUDIO] })), true);
    expect(server.calls.map((c) => c.path)).toEqual([
      "/api/v1/offloads/off-1/cancel",
      "/api/v1/copy-jobs/cj-2/cancel",
    ]);
  });
});
