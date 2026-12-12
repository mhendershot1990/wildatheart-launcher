import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { manifestFiles } from "@/test/fixtures/preview";
import type { ManifestFile } from "../../../shared/copyd";
import { PlanList } from "./PlanList";
import { excludePaths, planItems } from "./planItems";

afterEach(cleanup);

function Harness({ files, spy }: { files: ManifestFile[]; spy: (s: Set<string>) => void }) {
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const change = (next: Set<string>) => {
    spy(next);
    setExcluded(next);
  };
  return <PlanList items={planItems(files)} excluded={excluded} onExcludedChange={change} />;
}

const clip = (i: number) => `A003/A003_C00${i}_1201XQ.RDC/A003_C00${i}_1201XQ`;
const unclipped = manifestFiles.map((f) => ({ path: f.path, size: f.size, kind: f.kind }));
const R3D = (i: number) => `${clip(i)}_001.R3D`;

describe("PlanList", () => {
  it("selects by file without clips, with shift-click ranges, all/none and filters", () => {
    const spy = vi.fn();
    render(<Harness files={unclipped} spy={spy} />);
    expect(screen.getByText("10 to copy")).toBeTruthy();
    fireEvent.click(screen.getByText(R3D(1)));
    expect([...spy.mock.lastCall![0]]).toEqual([R3D(1)]);
    fireEvent.click(screen.getByText(R3D(3)), { shiftKey: true });
    // The anchor was deselected, so the range is deselected too: the R3D+RMD of clips 1-3.
    expect(spy.mock.lastCall![0].size).toBe(5);
    fireEvent.change(screen.getByPlaceholderText(/^Filter/), { target: { value: "*.rmd" } });
    expect(screen.getByText("Showing 4 of 10")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "None" }));
    expect(screen.getByText("3 to copy")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    fireEvent.change(screen.getByRole("combobox", { name: "All folders" }), {
      target: { value: "(top level)" },
    });
    expect(screen.getByText("Showing 1 of 10")).toBeTruthy();
  });

  it("groups a clip's files into one row", () => {
    const spy = vi.fn();
    render(<Harness files={manifestFiles} spy={spy} />);
    expect(screen.getByText("6 to copy")).toBeTruthy();
    fireEvent.click(screen.getByText(clip(2)));
    expect([...spy.mock.lastCall![0]]).toEqual([clip(2)]);
    fireEvent.change(screen.getByPlaceholderText(/^Filter/), { target: { value: "*_001.rmd" } });
    expect(screen.getByText("Showing 4 of 6")).toBeTruthy();
  });

  it("is read-only without onExcludedChange", () => {
    render(<PlanList items={planItems(manifestFiles)} excluded={new Set()} />);
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.getByText("Showing 6 of 6")).toBeTruthy();
  });
});

describe("excludePaths", () => {
  const items = planItems(manifestFiles);
  it("sends a fully deselected folder as the folder, else the files", () => {
    expect(excludePaths(items, new Set([clip(1)]))).toEqual(["A003/A003_C001_1201XQ.RDC"]);
    const all = new Set(items.filter((i) => i.clip).map((i) => i.key));
    expect(excludePaths(items, all)).toEqual(["A003"]);
    expect(excludePaths(items, new Set(["System/index.db"]))).toEqual(["System"]);
    expect(excludePaths(items, new Set(["._DS_Store"]))).toEqual(["._DS_Store"]);
    expect(excludePaths(items, new Set())).toEqual([]);
  });
});
