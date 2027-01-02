// @vitest-environment node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { presetNames, ResolveBusy, runScript, toLua } from "./resolve";

vi.mock("electron", () => ({ app: {} }));

let root: string;
beforeEach(() => (root = fs.mkdtempSync(path.join(os.tmpdir(), "relay-test-"))));
afterEach(() => fs.rmSync(root, { recursive: true }));

// render.lua itself isn't run here: in Resolve's script runner it reaches the Resolve that is open.
function run(...said: string[]) {
  const runner = path.join(root, "runner.sh");
  const lines = said.map((line) => `printf '${line}\\n'`);
  fs.writeFileSync(runner, ["#!/bin/sh", ...lines].join("\n"), { mode: 0o755 });
  const clips = [1, 2, 3, 4].map((n) => ({ file: `/n/${n}.mov`, folder: `/out/${n}` }));
  const progress = vi.fn();
  const signal = new AbortController().signal;
  return {
    made: runScript(runner, { preset: "P", project: "R", clips }, progress, signal),
    progress,
  };
}

it("hears what was made of each clip", async () => {
  const { made, progress } = run(
    "Resolve says hello",
    "RELAY\\tfailed\\t2\\tCan not read it",
    "RELAY\\tskipped\\t3",
    "RELAY\\tprogress\\t1",
    "RELAY\\tmade\\t1\\t/out/1/clip 1.mov",
    "RELAY\\tfinished",
  );
  expect(await made).toEqual([
    { file: "/out/1/clip 1.mov" },
    { problem: "Can not read it" },
    { file: null },
    { problem: "Resolve didn't get to it" },
  ]);
  expect(progress).toHaveBeenCalledWith(1);
});

it("tells a Resolve that is in use from a real problem", async () => {
  await expect(run("RELAY\\tbusy").made).rejects.toThrow(ResolveBusy);
  await expect(run("RELAY\\terror\\tNo preset").made).rejects.toThrow("No preset");
});

it("says so when the script ends early", async () => {
  const signal = new AbortController().signal;
  await expect(
    runScript("/usr/bin/true", { preset: "P", project: "R", clips: [] }, vi.fn(), signal),
  ).rejects.toThrow("Resolve stopped before it was done.");
});

it("writes a job the script can read", () => {
  const sequence = { FilePath: "/n/A.%04d.arx", StartIndex: 1, EndIndex: 9 };
  expect(
    toLua({
      preset: 'a "b"',
      project: "R",
      clips: [{ file: "/n/é", sequence, folder: undefined }],
    }),
  ).toBe(
    `{preset = "a \\"b\\"", project = "R", clips = {{file = "/n/é", sequence = {FilePath = "/n/A.%04d.arx", StartIndex = 1, EndIndex = 9}}}}`,
  );
});

it("finds the names of the saved presets", () => {
  const preset = (name: string) => `
  <Element>
   <DbKey>${name}</DbKey>
   <DbVal>
    <SyRecordInfo DbId="1">
     <Map><Element><DbKey>h264_level</DbKey><DbVal>4</DbVal></Element></Map>
    </SyRecordInfo>
   </DbVal>
  </Element>`;
  expect(presetNames(`<PresetList>${preset("Proxy")}${preset("A &amp; B")}</PresetList>`)).toEqual([
    "Proxy",
    "A & B",
  ]);
});
