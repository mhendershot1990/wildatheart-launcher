import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { noExisting, scanSummary } from "@/test/fixtures/offload";
import type { TargetCheck } from "../../../shared/copyd";
import { button, click, goOn, openVolumes as open, scan, toReview } from "./wizardTesting";

// The wizard's safety checks: a source that only wraps one folder, and planned files that are
// already at a destination before the copy starts.

afterEach(cleanup);

describe("nested same-name source", () => {
  it("warns and rescans the inner folder in one click", async () => {
    const bridge = open((b) => {
      b.copyd.scan = vi.fn(async () => ({
        ...scanSummary,
        scanId: "scan-1",
        source: "/Volumes/ocn/C004R25P",
        nested: { inner: "C004R25P", sameName: true },
      }));
      b.copyd.scanInner = vi.fn(async () => ({
        ...scanSummary,
        scanId: "scan-2",
        source: "/Volumes/ocn/C004R25P/C004R25P",
      }));
    });
    await scan();
    const alert = await screen.findByRole("alert");
    expect(button("Continue").disabled).toBe(true);
    expect(alert.textContent).toMatch(/lands one folder deeper.*C004R25P\/C004R25P/);
    click("Use the inner folder instead");
    expect(await screen.findByText("/Volumes/ocn/C004R25P/C004R25P")).toBeTruthy();
    expect(bridge.copyd.scanInner).toHaveBeenCalledWith("scan-1");
    expect(screen.getByRole("textbox", { name: /^Roll name/ })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("only hints at a single folder with another name, and Keep as is carries on", async () => {
    const bridge = open((b) => {
      b.copyd.scan = vi.fn(async () => ({
        ...scanSummary,
        scanId: "scan-1",
        nested: { inner: "DCIM", sameName: false },
      }));
    });
    await scan();
    expect((await screen.findByRole("note")).textContent).toMatch(/only holds one folder, DCIM/);
    click("Keep as is");
    expect(screen.queryByText(/only holds one folder/)).toBeNull();
    expect(bridge.copyd.scanInner).not.toHaveBeenCalled();
  });
});

const C1 = "A003/A003_C001_1201XQ.RDC/A003_C001_1201XQ_001.R3D";
const C2 = "A003/A003_C002_1201XQ.RDC/A003_C002_1201XQ_001.R3D";

/** On the NAS: clip 1 differs, clip 2 is identical; an earlier copy left an MHL history. */
function found(offloadUuid: string): TargetCheck {
  const base = noExisting(offloadUuid);
  const nas = { ...base.destinations[0], identical: 1, different: 1 };
  nas.history = [{ folder: "Graded", generations: 2 }];
  return {
    ...base,
    destinations: [nas],
    existing: [
      { path: C1, on: [{ label: "NAS", target: `Graded/${C1}`, state: "different", size: 90 }] },
      { path: C2, on: [{ label: "NAS", target: `Graded/${C2}`, state: "identical", size: 100 }] },
    ],
  };
}

async function toExisting(bridge: ReturnType<typeof open>) {
  bridge.copyd.checkTargets = vi
    .fn()
    .mockImplementationOnce(async (uuid: string) => found(uuid))
    .mockImplementation(async (uuid: string) => noExisting(uuid));
  await toReview();
  await goOn("Start copy");
  expect(
    await screen.findByText(/2 planned files are already on NAS: 1 identical, 1 different/),
  ).toBeTruthy();
}

describe("existing files at the destinations", () => {
  it("summarises, lists and needs an explicit overwrite naming the destination", async () => {
    const bridge = open();
    await toExisting(bridge);
    expect(bridge.copyd.start).not.toHaveBeenCalled();
    expect(screen.getByText(/ASC-MHL history found/)).toBeTruthy();
    expect(screen.getByText("Graded/ascmhl")).toBeTruthy();
    expect(screen.getByText(C1)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /skip identical/i })).toBeNull();
    const overwrite = button("Overwrite 2 files on NAS");
    expect(overwrite.disabled).toBe(true);
    fireEvent.click(screen.getByRole("checkbox", { name: /Replace 1 different file on NAS/ }));
    expect(overwrite.disabled).toBe(false);
    fireEvent.click(overwrite);
    await vi.waitFor(() =>
      expect(bridge.copyd.start).toHaveBeenCalledWith("o-9", { overwrite: true }),
    );
  });

  it("skips the existing clips by registering again without them", async () => {
    const bridge = open();
    await toExisting(bridge);
    click("Skip 2 existing files");
    await vi.waitFor(() => expect(bridge.copyd.start).toHaveBeenCalledWith("o-9"));
    expect(bridge.copyd.withdraw).toHaveBeenCalledWith("o-9");
    const second = vi.mocked(bridge.copyd.register).mock.calls[1][0];
    expect(second.exclude).toEqual(["A003/A003_C001_1201XQ.RDC", "A003/A003_C002_1201XQ.RDC"]);
  });

  it("cancel withdraws the registration and copies nothing", async () => {
    const bridge = open();
    await toExisting(bridge);
    click(/Cancel — don't copy/);
    await vi.waitFor(() => expect(bridge.copyd.withdraw).toHaveBeenCalledWith("o-9"));
    expect(await screen.findByRole("button", { name: "Start copy" })).toBeTruthy();
    expect(bridge.copyd.start).not.toHaveBeenCalled();
  });
});
