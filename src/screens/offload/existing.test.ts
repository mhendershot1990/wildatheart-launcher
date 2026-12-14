import { describe, expect, it } from "vitest";
import { noExisting } from "@/test/fixtures/offload";
import { manifestFiles } from "@/test/fixtures/preview";
import type { TargetCheck } from "../../../shared/copyd";
import { excludeExisting, existingSummary, hasExisting, overwriteLabel } from "./existing";
import { planItems } from "./planItems";

const C1 = "A003/A003_C001_1201XQ.RDC/A003_C001_1201XQ_001.R3D";

function check(): TargetCheck {
  const nas = { ...noExisting("o").destinations[0], identical: 2, different: 1 };
  const shuttle = { ...nas, label: "SHUTTLE", identical: 0, different: 0 };
  return {
    ...noExisting("o"),
    destinations: [nas, shuttle],
    existing: [
      { path: C1, target: C1, on: [{ label: "NAS", state: "different", size: 1 }] },
      {
        path: "System/index.db",
        target: "x",
        on: [{ label: "NAS", state: "identical", size: 96 }],
      },
      { path: "._DS_Store", target: "y", on: [{ label: "NAS", state: "identical", size: 4 }] },
    ],
  };
}

describe("existing targets", () => {
  it("counts identical and differing files per summary; missing ones aren't there", () => {
    expect(hasExisting(noExisting("o"))).toBe(false);
    const s = existingSummary(check());
    expect(s).toEqual({
      files: 3,
      identical: 2,
      different: 1,
      existingOn: ["NAS"],
      differentOn: ["NAS"],
    });
    expect(overwriteLabel(s)).toBe("Overwrite 3 files on NAS");
  });

  it("adds the rows holding existing files to the exclusions, a clip whole", () => {
    const items = planItems(manifestFiles);
    const next = excludeExisting(
      items,
      new Set(["A003/A003_C004_1201XQ.RDC/A003_C004_1201XQ"]),
      check(),
    );
    expect([...next].sort()).toEqual([
      "._DS_Store",
      "A003/A003_C001_1201XQ.RDC/A003_C001_1201XQ",
      "A003/A003_C004_1201XQ.RDC/A003_C004_1201XQ",
      "System/index.db",
    ]);
  });
});
