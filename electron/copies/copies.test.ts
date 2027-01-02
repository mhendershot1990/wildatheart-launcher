// @vitest-environment node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { JobDetail } from "../../shared/copyd";
import { checkFolders, checkSpace } from "./checks";
import { createCopies, readResult } from "./copies";

let root: string;
const at = (...names: string[]) => path.join(root, ...names);

beforeEach(() => {
  root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "copies-")));
  fs.mkdirSync(at("CARD", "CLIPS"), { recursive: true });
  fs.mkdirSync(at("NAS", "OLD"), { recursive: true });
  fs.writeFileSync(at("NAS", "OLD", "a.mov"), "a");
});
afterEach(() => fs.rmSync(root, { recursive: true }));

const check = (name: string, ...destinations: string[]) =>
  checkFolders({ source: at("CARD"), name, destinations });

it("makes a new folder in each destination", () => {
  expect(check(" A002 ", at("NAS"))).toEqual({ source: at("CARD"), targets: [at("NAS", "A002")] });
});

it("refuses a copy that would mix, loop or go to a missing drive", () => {
  expect(() => check("OLD", at("NAS"))).toThrow("already exists");
  expect(() => check("A002", at("CARD", "CLIPS"))).toThrow("into itself");
  expect(() => check("CARD", root)).toThrow("into itself");
  expect(() => check("A002", at("UNPLUGGED"))).toThrow("Is the drive connected?");
  expect(() => check("A002", at("NAS"), at("NAS"))).toThrow("listed twice");
  expect(() => check("a/b", at("NAS"))).toThrow("Give the folder a name");
  expect(() => checkSpace([{ target: at("NAS", "A002"), bytes: 1e18 }])).toThrow(
    "Not enough space",
  );
});

it("counts a file as verified only where its checksum matched", async () => {
  const log = at("log.ndjson");
  const lines = [
    { schema: "wah-transfer-log/1" },
    { path: "a", size: 1, destinations: { d1: { state: "verified" }, d2: { state: "written" } } },
    { path: "b", size: 1, destinations: { d1: { state: "verified" }, d2: { state: "verified" } } },
    { path: "c", size: 1, error: "read error", destinations: { d1: { state: "failed" } } },
    { summary: {} },
  ];
  fs.writeFileSync(log, lines.map((line) => JSON.stringify(line)).join("\n"));
  const destinations = ["d1", "d2"].map((id) => ({ id, rootPath: `/${id}`, status: "failed" }));
  const result = await readResult({ destinations } as JobDetail, log, []);
  expect(result.backups.map((b) => [b.verified, b.files])).toEqual([
    [2, 3],
    [1, 3],
  ]);
  expect(result.files.map((f) => f.problem)).toEqual(["Not copied", "read error", undefined]);
});

it("lists an image sequence as one file, and names the frames with a problem", async () => {
  const log = at("log.ndjson");
  const frames = ["A.0008.arx", "A.0009.arx", "A.0010.arx", "A.0012.arx"];
  const states = ["verified", "failed", "failed", "verified"];
  const lines = frames.map((path, i) => ({
    path,
    size: 2,
    error: states[i] === "failed" ? "read error" : undefined,
    destinations: { d1: { state: states[i] } },
  }));
  fs.writeFileSync(log, lines.map((line) => JSON.stringify(line)).join("\n"));
  const clip = {
    name: "A",
    rule: "arri",
    files: frames.map((path) => ({ path, role: "essence" })),
  };
  const destinations = [{ id: "d1", rootPath: "/d1", status: "failed" }];
  const result = await readResult({ destinations } as JobDetail, log, [clip]);
  expect(result.backups).toEqual([{ path: "/d1", files: 4, verified: 2 }]);
  expect(result.files).toEqual([
    { path: "A.####.arx", size: 8, frames: "8-10,12", problem: "Frames 9-10: read error" },
  ]);
});

it("says a copy has started before it starts the next one", async () => {
  const order: string[] = [];
  const request = vi.fn(async (cmd: string, params: { label?: string }) => {
    if (cmd === "jobs") return { jobs: [] };
    if (cmd === "scan") return { manifestPath: at("none"), fileCount: 1, totalBytes: 1 };
    order.push(`start ${params.label}`);
    return { jobId: params.label };
  });
  const { startAll } = createCopies(async () => ({ request }) as never);
  const plan = (label: string) => ({ source: at("CARD"), targets: [at("NAS", label)], label });
  await startAll([plan("A"), plan("B")], (jobId) => order.push(`started ${jobId}`));
  expect(order).toEqual(["start A", "started A", "start B", "started B"]);
});
