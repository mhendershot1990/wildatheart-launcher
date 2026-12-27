import { describe, expect, it } from "vitest";
import { manifestFiles } from "@/test/fixtures/preview";
import { buildTree, itemKeys, skippedFiles, tagPaths, treeRows } from "./fileTree";
import { excludePaths, planItems } from "./planItems";
import { applyTag, clearTags, effectiveTag, placeOf, setPlace } from "./tagging";

const items = planItems(manifestFiles);
const CLIP = "A003/A003_C001_1201XQ.RDC/A003_C001_1201XQ";

describe("tags", () => {
  it("take every detail from the longest path that sets it", () => {
    const tags = {
      Docs: { asset_type: "document", path_templates: ["documents"] },
      "Docs/scan.pdf": { asset_type: "audio" },
    };
    expect(effectiveTag(tags, "Docs/scan.pdf")).toEqual({
      asset_type: "audio",
      path_templates: ["documents"],
    });
    expect(effectiveTag(tags, "Docs2/scan.pdf")).toEqual({});
  });

  it("change only the details given, and can be cleared", () => {
    const tags = applyTag({ Docs: { asset_type: "document" } }, ["Docs"], { lang: "en" });
    expect(tags).toEqual({ Docs: { asset_type: "document", lang: "en" } });
    expect(clearTags(tags, ["Docs"])).toEqual({});
  });

  it("place a type by one row, leaving more specific rows alone", () => {
    const special = { match: { asset_type: "ocf", card_format: "red" }, path_templates: ["red"] };
    const rows = setPlace([special], "ocf", { path_templates: ["originals"], keep: "all" });
    expect(placeOf(rows, "ocf")?.path_templates).toEqual(["originals"]);
    expect(setPlace(rows, "ocf", null)).toEqual([special]);
  });
});

describe("file tree", () => {
  const tree = buildTree(items);

  it("counts files and sizes per folder and shows a clip as one row", () => {
    expect(treeRows(tree, new Set()).map((r) => [r.id, r.files, r.bytes])).toEqual([
      ["A003/", 8, 800],
      ["Docs/", 2, 100],
    ]);
    const open = new Set(["A003/", "A003/A003_C001_1201XQ.RDC/"]);
    const clip = treeRows(tree, open).find((r) => r.id === CLIP);
    expect(clip).toMatchObject({ depth: 2, files: 2, tagPath: manifestFiles[0].path });
  });

  it("tags folders by path and skips every file in them", () => {
    const picked = new Set(["Docs/", CLIP]);
    expect(tagPaths(picked, items)).toEqual(["Docs", manifestFiles[0].path]);
    const skipped = new Set(itemKeys(picked, items));
    expect(excludePaths(items, skipped)).toEqual(["A003/A003_C001_1201XQ.RDC", "Docs"]);
    expect(skippedFiles(items, skipped).get("A003/")).toBe(2);
  });
});
