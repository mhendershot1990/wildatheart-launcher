import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "@/App";
import { installFakeBridge } from "@/test/fakeBridge";
import { noExisting, scanSummary } from "@/test/fixtures/offload";
import type { TargetCheck } from "../../../shared/copyd";

// The wizard's safety checks: a source that only wraps one folder, and planned files that are
// already at a destination before the copy starts.

afterEach(cleanup);

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>("button", { name });

function open(setup?: (bridge: ReturnType<typeof installFakeBridge>) => void) {
  const bridge = installFakeBridge();
  setup?.(bridge);
  window.location.hash = "#/p/p-001/volumes";
  render(<App />);
  return bridge;
}

async function scanAsIs() {
  fireEvent.click(await screen.findByRole("button", { name: "Offload…" }));
  fireEvent.click(await screen.findByRole("radio", { name: /As-is/ }));
  click("Scan");
}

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
    await scanAsIs();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/lands one folder deeper.*C004R25P\/C004R25P/);
    click("Use the inner folder instead");
    expect(await screen.findByText(/8 to copy/)).toBeTruthy(); // on to the review
    expect(bridge.copyd.scanInner).toHaveBeenCalledWith("scan-1");
    expect(screen.getByText("/Volumes/ocn/C004R25P/C004R25P")).toBeTruthy();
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
    await scanAsIs();
    expect((await screen.findByRole("note")).textContent).toMatch(/only holds one folder, DCIM/);
    click("Keep as is");
    expect(await screen.findByText(/8 to copy/)).toBeTruthy();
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
      { path: C1, target: `Graded/${C1}`, on: [{ label: "NAS", state: "different", size: 90 }] },
      { path: C2, target: `Graded/${C2}`, on: [{ label: "NAS", state: "identical", size: 100 }] },
    ],
  };
}

async function toExisting(bridge: ReturnType<typeof open>) {
  bridge.copyd.checkTargets = vi
    .fn()
    .mockImplementationOnce(async (uuid: string) => found(uuid))
    .mockImplementation(async (uuid: string) => noExisting(uuid));
  await scanAsIs();
  expect(await screen.findByText(/8 to copy/)).toBeTruthy();
  click("Continue");
  fireEvent.click(await screen.findByRole("checkbox", { name: /^NAS/ }));
  click("Start copy");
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

  it("excludes the existing clips by registering again without them", async () => {
    const bridge = open();
    await toExisting(bridge);
    click("Exclude 2 existing files");
    await vi.waitFor(() => expect(bridge.copyd.start).toHaveBeenCalledWith("o-9"));
    expect(bridge.copyd.cancel).toHaveBeenCalledWith("o-9");
    const second = vi.mocked(bridge.copyd.register).mock.calls[1][0];
    expect(second.exclude).toEqual(["A003/A003_C001_1201XQ.RDC", "A003/A003_C002_1201XQ.RDC"]);
  });

  it("cancel withdraws the registration and copies nothing", async () => {
    const bridge = open();
    await toExisting(bridge);
    click(/Cancel — don't copy/);
    await vi.waitFor(() => expect(bridge.copyd.cancel).toHaveBeenCalledWith("o-9"));
    expect(await screen.findByRole("button", { name: "Start copy" })).toBeTruthy();
    expect(bridge.copyd.start).not.toHaveBeenCalled();
  });
});
