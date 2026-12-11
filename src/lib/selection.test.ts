import { describe, expect, it } from "vitest";
import { clickSelection, selectionCounts, visibleOrder, withAll, withoutAll } from "./selection";
import { textMatcher } from "./textFilter";

const order = visibleOrder(["a", "b", "c", "d", "e"]);
const plain = { shiftKey: false, metaKey: false, ctrlKey: false };
const shift = { ...plain, shiftKey: true };
const cmd = { ...plain, metaKey: true };

describe("clickSelection", () => {
  it("toggles a row on click and on ⌘-click, keeping the rest", () => {
    const one = clickSelection(new Set(), "b", null, order, plain);
    expect([...one]).toEqual(["b"]);
    const two = clickSelection(one, "d", "b", order, cmd);
    expect([...two].sort()).toEqual(["b", "d"]);
    expect([...clickSelection(two, "b", "d", order, cmd)]).toEqual(["d"]);
  });

  it("shift-click selects the range from the anchor, in either direction", () => {
    expect([...clickSelection(new Set(["b"]), "d", "b", order, shift)].sort()).toEqual([
      "b",
      "c",
      "d",
    ]);
    expect([...clickSelection(new Set(["c"]), "a", "c", order, shift)].sort()).toEqual([
      "a",
      "b",
      "c",
    ]);
  });

  it("shift-click after deselecting the anchor deselects the range", () => {
    const all = new Set(["a", "c", "d", "e"]); // "b" was just deselected
    expect([...clickSelection(all, "d", "b", order, shift)].sort()).toEqual(["a", "e"]);
  });

  it("uses the shown order, skipping filtered-out rows", () => {
    const filtered = visibleOrder(["e", "a", "c"]);
    expect([...clickSelection(new Set(["e"]), "c", "e", filtered, shift)].sort()).toEqual([
      "a",
      "c",
      "e",
    ]);
  });

  it("falls back to a toggle when the anchor is hidden or unset", () => {
    expect([...clickSelection(new Set(), "c", "zz", order, shift)]).toEqual(["c"]);
    expect([...clickSelection(new Set(), "c", null, order, shift)]).toEqual(["c"]);
  });

  it("handles a few thousand rows quickly", () => {
    const ids = Array.from({ length: 5000 }, (_, i) => `id-${i}`);
    const big = visibleOrder(ids);
    const start = performance.now();
    const sel = clickSelection(new Set(["id-0"]), "id-4999", "id-0", big, shift);
    expect(sel.size).toBe(5000);
    expect(selectionCounts(sel, ids).header).toBe("all");
    expect(performance.now() - start).toBeLessThan(200);
  });
});

describe("all / none and counts", () => {
  it("acts on the shown rows only and counts hidden selections", () => {
    const shown = ["b", "c"];
    const all = withAll(new Set(["e"]), shown);
    expect([...all].sort()).toEqual(["b", "c", "e"]);
    expect(selectionCounts(all, shown)).toEqual({ visible: 2, hidden: 1, header: "all" });
    expect([...withoutAll(all, shown)]).toEqual(["e"]);
    expect(selectionCounts(new Set(["b"]), shown).header).toBe("some");
    expect(selectionCounts(new Set(["e"]), shown).header).toBe("none");
  });
});

describe("textMatcher", () => {
  const hay = ["A001_C003_1201XQ", "A001/CLIP/A001_C003_1201XQ.R3D"];
  it("matches substrings case-insensitively", () => {
    expect(textMatcher("c003")(hay)).toBe(true);
    expect(textMatcher("  ")(hay)).toBe(true);
    expect(textMatcher("B001")(hay)).toBe(false);
  });
  it("matches whole-string globs with * and ?", () => {
    expect(textMatcher("a001_*")(hay)).toBe(true);
    expect(textMatcher("*.r3d")(hay)).toBe(true);
    expect(textMatcher("*.rmd")(hay)).toBe(false);
    expect(textMatcher("A001_C00?_1201XQ")(hay)).toBe(true);
    expect(textMatcher("C003*")(hay)).toBe(false);
  });
  it("treats regex characters literally", () => {
    expect(textMatcher("(.+)*")(["(.+)x"])).toBe(true);
    expect(textMatcher("a.b*")(["axb"])).toBe(false);
  });
});
