// @vitest-environment node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { TargetCheck } from "../../shared/copyd";
import type { CommitOut, PlanLineOut } from "../copyd/types";
import { COMMIT, OFFLOAD, REG, SCAN, setup } from "./handlerTesting";
import { nestedSource } from "./sourceShape";

// The wizard's safety checks against real folders: a source that only wraps one folder, and
// planned targets that already exist on a destination.

let tmp: string;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wah-checks-"));
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

function write(rel: string, content = "x", mtime?: Date) {
  const file = path.join(tmp, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
  if (mtime) fs.utimesSync(file, mtime, mtime);
  return file;
}

describe("nestedSource", () => {
  it("flags one folder named like the source, case-insensitively, ignoring junk", async () => {
    write("ocn/C004R25P/c004r25p/A001.R3D");
    for (const junk of [
      ".DS_Store",
      "._C004R25P",
      ".Spotlight-V100/x",
      ".fseventsd/x",
      ".Trashes/x",
    ])
      write(`ocn/C004R25P/${junk}`);
    expect(await nestedSource(path.join(tmp, "ocn/C004R25P"))).toEqual({
      inner: "c004r25p",
      sameName: true,
    });
  });

  it("flags a single folder with another name more softly", async () => {
    write("CARD/DCIM/A.MOV");
    expect(await nestedSource(path.join(tmp, "CARD"))).toEqual({ inner: "DCIM", sameName: false });
  });

  it("leaves real cards alone: a file next to the folder, two folders, a missing source", async () => {
    write("A/A/x");
    write("A/readme.txt");
    write("B/one/x");
    write("B/two/x");
    write("C/only-a-file");
    for (const dir of ["A", "B", "C", "missing"]) {
      expect(await nestedSource(path.join(tmp, dir))).toBeNull();
    }
  });
});

describe("copyd:scan / copyd:scan-inner", () => {
  it("reports the nested folder and rescans it from the kept scan, not a renderer path", async () => {
    write("C004R25P/C004R25P/A001.R3D");
    const { handlers, offloads } = setup();
    const outer = (await handlers["copyd:scan"](path.join(tmp, "C004R25P"))) as {
      scanId: string;
      nested: unknown;
    };
    expect(outer.nested).toEqual({ inner: "C004R25P", sameName: true });
    const inner = (await handlers["copyd:scan-inner"](outer.scanId)) as { source: string };
    expect(offloads.scan).toHaveBeenLastCalledWith(path.join(tmp, "C004R25P/C004R25P"));
    expect(inner.source).toBe(path.join(tmp, "C004R25P/C004R25P"));
    await expect(handlers["copyd:scan-inner"](outer.scanId)).rejects.toThrow(/scan the card/);
    await expect(handlers["copyd:scan-inner"]("/etc")).rejects.toThrow(/scan the card/);
  });
});

const MTIME = new Date("2026-12-01T10:00:00Z");

/** A card with three planned files, a NAS holding two of them, and an older ASC-MHL history. */
function scenario() {
  const manifest = write(
    "manifest.ndjson",
    [
      JSON.stringify({ schema: "manifest/1" }),
      ...["A001/same.R3D", "A001/changed.R3D", "A001/new.R3D"].map((p) =>
        JSON.stringify({ path: p, size: 4, mtime: MTIME.toISOString() }),
      ),
    ].join("\n"),
  );
  write("nas/Footage/A001/A001/same.R3D", "abcd", MTIME);
  write("nas/Footage/A001/A001/changed.R3D", "abcdef", MTIME);
  write("nas/Footage/A001/ascmhl/0001_A001_2026-12-01.mhl");
  const plan: PlanLineOut[] = ["same", "changed", "new"].map((n) => ({
    path: `A001/${n}.R3D`,
    clip: null,
    action: "copy",
    asset_type: "ocf",
    target_folder: "Footage/A001",
  }));
  plan.push({ ...plan[0], path: "A001/skipped.RMD", action: "skip", target_folder: null });
  const destinations = [
    { label: "NAS", root: path.join(tmp, "nas"), attempt: 1 },
    { label: "SHUTTLE", root: path.join(tmp, "shuttle"), attempt: 1 },
  ].map((d) => ({
    ...d,
    destination_path: "",
    absolute_destination_path: d.root,
    state: null,
    copy_destination_id: null,
  }));
  const commit: CommitOut = { ...COMMIT, offload: { ...OFFLOAD, destinations } };
  return setup({}, { scan: { ...SCAN, manifestPath: manifest }, commit, plan });
}

async function registered(s: ReturnType<typeof setup>) {
  const { scanId } = (await s.handlers["copyd:scan"](path.join(tmp, "card"))) as {
    scanId: string;
  };
  await s.handlers["copyd:register"](REG, scanId);
  return scanId;
}

describe("copyd:check-targets", () => {
  it("counts identical, differing and missing targets per destination, and MHL history", async () => {
    const s = scenario();
    await registered(s);
    const check = (await s.handlers["copyd:check-targets"]("o-1")) as TargetCheck;
    expect(check.planned).toBe(3);
    const [nas, shuttle] = check.destinations;
    expect(nas).toMatchObject({ label: "NAS", checked: 3, identical: 1, different: 1 });
    expect(nas.history).toEqual([{ folder: "Footage/A001", generations: 1 }]);
    expect(shuttle).toMatchObject({ identical: 0, different: 0, history: [] });
    expect(check.existing).toEqual([
      {
        path: "A001/changed.R3D",
        target: "Footage/A001/A001/changed.R3D",
        on: [{ label: "NAS", state: "different", size: 6 }],
      },
      {
        path: "A001/same.R3D",
        target: "Footage/A001/A001/same.R3D",
        on: [{ label: "NAS", state: "identical", size: 4 }],
      },
    ]);
  });

  it("only checks offloads registered here", async () => {
    const s = scenario();
    await expect(s.handlers["copyd:check-targets"]("o-1")).rejects.toThrow(/register it again/);
  });
});

describe("copyd:start never overwrites silently", () => {
  it("refuses while targets exist, naming the destination, until overwrite is confirmed", async () => {
    const s = scenario();
    await registered(s);
    await expect(s.handlers["copyd:start"]("o-1")).rejects.toThrow(
      /2 planned files already exist on NAS/,
    );
    expect(s.offloads.start).not.toHaveBeenCalled();
    await s.handlers["copyd:start"]("o-1", { overwrite: true });
    // The confirmation reaches wah-copyd as the job's overwrite option.
    expect(s.offloads.start).toHaveBeenCalledWith(expect.anything(), { overwrite: true }, true);
  });

  it("wants a check shown before an overwrite confirmation counts", async () => {
    const s = scenario();
    await registered(s);
    await expect(s.handlers["copyd:start"]("o-1", { overwrite: true })).rejects.toThrow(
      /Check the destinations/,
    );
  });

  it("starts straight away when nothing is there", async () => {
    const s = scenario();
    fs.rmSync(path.join(tmp, "nas"), { recursive: true });
    await registered(s);
    await s.handlers["copyd:start"]("o-1");
    // Nothing confirmed: wah-copyd refuses any target that appears meanwhile on its own.
    expect(s.offloads.start).toHaveBeenCalledWith(expect.anything(), undefined, false);
  });
});

describe("withdraw and register again (exclude the existing files)", () => {
  it("keeps the scan and the roll, so the same targets stay under the same roll", async () => {
    const s = scenario();
    const scanId = await registered(s);
    await s.handlers["copyd:cancel"]("o-1");
    expect(s.offloads.cancel).toHaveBeenCalledWith("o-1", []);
    await expect(s.handlers["copyd:check-targets"]("o-1")).rejects.toThrow(/register it again/);
    // As-is sends no roll name: the withdrawn one is used, with the new exclusions.
    const asIs = { ...REG, roll_name: undefined, layout: "as_is", exclude: ["A001/same.R3D"] };
    await s.handlers["copyd:register"](asIs, scanId);
    expect(s.offloads.stage).toHaveBeenCalledTimes(2);
    expect((s.offloads.stage.mock.calls as unknown[][])[1]).toEqual([
      expect.objectContaining({ roll_name: "A001", exclude: ["A001/same.R3D"] }),
      expect.objectContaining({ fileCount: 3 }),
    ]);
  });
});
