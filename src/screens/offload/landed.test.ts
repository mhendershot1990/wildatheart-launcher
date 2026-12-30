import { expect, it } from "vitest";
import { landedIn } from "./landed";

it("gives the whole folder the files went to, per destination", () => {
  const line = (name: string) => ({
    action: "copy" as const,
    targets: { "/Volumes/NAS": `Show/Video/A002/${name}`, "/Volumes/LTO": `NAS/${name}` },
  });
  expect(landedIn([line("C001.RDC/a.R3D"), line("C002.RDC/b.R3D")])).toEqual([
    { root: "/Volumes/NAS", folder: "/Volumes/NAS/Show/Video/A002" },
    { root: "/Volumes/LTO", folder: "/Volumes/LTO/NAS" },
  ]);
  expect(landedIn([])).toEqual([]);
});
