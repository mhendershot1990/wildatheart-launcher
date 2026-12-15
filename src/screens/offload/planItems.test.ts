import { describe, expect, it } from "vitest";
import { manifestFiles } from "@/test/fixtures/preview";
import { planItems, profileOverrides } from "./planItems";

const items = planItems(manifestFiles);
const CLIP1 = "A003/A003_C001_1201XQ.RDC/A003_C001_1201XQ";
const FIRST_FILE = "A003/A003_C001_1201XQ.RDC/A003_C001_1201XQ_001.R3D";

describe("profileOverrides", () => {
  it("sends one path per row: the row's first file", () => {
    expect(profileOverrides(items, { [CLIP1]: "graded" }, new Set())).toEqual({
      [FIRST_FILE]: "graded",
    });
  });

  it("leaves out deselected rows and rows that aren't in the list any more", () => {
    const chosen = { [CLIP1]: "graded", "gone/clip": "proxy" };
    expect(profileOverrides(items, chosen, new Set([CLIP1]))).toEqual({});
  });

  it("keeps a file without a clip under its own path", () => {
    const result = profileOverrides(items, { "._DS_Store": "proxy" }, new Set());
    expect(result).toEqual({ "._DS_Store": "proxy" });
  });
});
