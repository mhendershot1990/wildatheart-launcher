import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PlanLine } from "@/api/types";
import { planLines } from "@/test/fixtures/offload";
import { PlanList } from "./PlanList";
import { planItems } from "./planItems";

afterEach(cleanup);

function Harness({ lines, spy }: { lines: PlanLine[]; spy: (s: Set<string>) => void }) {
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const change = (next: Set<string>) => {
    spy(next);
    setExcluded(next);
  };
  return <PlanList items={planItems(lines)} excluded={excluded} onExcludedChange={change} />;
}

const R3D = (i: number) => `A003/A003_C00${i}_1201XQ.RDC/A003_C00${i}_1201XQ_001.R3D`;

describe("PlanList", () => {
  it("selects by file when the plan doesn't group clips, reporting exclusions", () => {
    const spy = vi.fn();
    render(<Harness lines={planLines} spy={spy} />);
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
    fireEvent.change(screen.getByRole("combobox", { name: "All actions" }), {
      target: { value: "skip" },
    });
    expect(screen.getByText("Showing 2 of 10")).toBeTruthy();
  });

  it("groups files into one row per clip when the plan names clips", () => {
    const spy = vi.fn();
    const lines = planLines.map((l) => ({
      ...l,
      clip: l.action === "copy" ? l.path.split("/")[1].replace(".RDC", "") : null,
    }));
    render(<Harness lines={lines} spy={spy} />);
    expect(screen.getByText("6 to copy")).toBeTruthy();
    fireEvent.click(screen.getByText("A003_C002_1201XQ"));
    expect([...spy.mock.lastCall![0]]).toEqual(["A003_C002_1201XQ"]);
    fireEvent.change(screen.getByPlaceholderText(/^Filter/), { target: { value: "*_001.rmd" } });
    expect(screen.getByText("Showing 4 of 6")).toBeTruthy();
  });

  it("is read-only without onExcludedChange", () => {
    render(<PlanList items={planItems(planLines)} excluded={new Set()} />);
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.getByText("Showing 10 of 10")).toBeTruthy();
  });
});
