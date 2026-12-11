import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "@/App";
import { installFakeBridge } from "@/test/fakeBridge";
import { job, offloads } from "@/test/fixtures/offload";
import { CANCELLABLE_OFFLOAD, needsAttention } from "@/lib/status";
import type { JobDetail } from "../../../shared/copyd";
import { retryTarget } from "./OffloadCard";

afterEach(cleanup);

function open(jobs: JobDetail[] = []) {
  const bridge = installFakeBridge();
  bridge.copyd.jobs = vi.fn(async () => jobs);
  window.location.hash = "#/p/p-001/offloads";
  render(<App />);
  return bridge;
}

const failedHere = job({ jobId: "job-3", externalRef: "o-3", state: "failed" });
const copyingHere = job({ jobId: "job-4", externalRef: "o-4", bytesDone: 250, filesDone: 3 });

describe("offload actions", () => {
  it("retries a failed offload, or one destination, when its job ran here", async () => {
    const bridge = open([failedHere]);
    await screen.findByText("Transfer failed: destination disconnected.");
    const retries = await screen.findAllByRole("button", { name: "Retry" });
    fireEvent.click(retries[0]);
    await vi.waitFor(() =>
      expect(bridge.copyd.retry).toHaveBeenCalledWith("o-3", "job-3", undefined),
    );
    fireEvent.click(retries[1]);
    await vi.waitFor(() =>
      expect(bridge.copyd.retry).toHaveBeenCalledWith("o-3", "job-3", "SHUTTLE_07"),
    );
  });

  it("offers no retry for a job that ran on another workstation", async () => {
    open([]);
    await screen.findByText("Transfer failed: destination disconnected.");
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
    expect(retryTarget(offloads[0], [job({ jobId: "job-x", externalRef: "o-other" })])).toBeNull();
  });

  it("offers cancel only where the server allows it, and cancels the local jobs", async () => {
    const bridge = open([copyingHere]);
    expect(await screen.findByText(/3 \/ 10 files .* 25%/)).toBeTruthy();
    const cancels = screen.getAllByRole("button", { name: "Cancel" });
    expect(cancels).toHaveLength(1); // o-4 copying; not o-3 failed
    fireEvent.click(cancels[0]);
    await vi.waitFor(() => expect(bridge.copyd.cancel).toHaveBeenCalledWith("o-4", ["job-4"]));
  });
});

describe("offload status sets", () => {
  it("match the server's cancel transitions and the attention filter", () => {
    for (const s of [
      "registering",
      "pending",
      "not_started",
      "queued",
      "copying",
      "suspended",
      "stalled",
    ])
      expect(CANCELLABLE_OFFLOAD.has(s)).toBe(true);
    for (const s of ["reconciling", "failed", "completed_with_warnings", "completed", "canceled"])
      expect(CANCELLABLE_OFFLOAD.has(s)).toBe(false);
    expect(["failed", "completed_with_warnings", "reconciling"].every(needsAttention)).toBe(true);
    expect(["completed", "canceled"].some(needsAttention)).toBe(false);
  });
});
