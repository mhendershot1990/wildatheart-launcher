import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "@/App";
import { installFakeBridge } from "@/test/fakeBridge";
import { job } from "@/test/fixtures/offload";
import { CANCELLABLE_OFFLOAD, needsAttention } from "@/lib/status";
import type { JobDetail } from "../../../shared/copyd";
import { choose, click, goOn } from "./wizardTesting";

afterEach(cleanup);

function open(jobs: JobDetail[] = [], queue: string[] = []) {
  const bridge = installFakeBridge();
  bridge.copyd.jobs = vi.fn(async () => jobs);
  bridge.copyd.queue = vi.fn(async () => queue);
  window.location.hash = "#/p/p-001/offloads";
  render(<App />);
  return bridge;
}

const failedHere = job({ jobId: "job-3", externalRef: "cj-3", state: "failed" });
const copyingHere = job({ jobId: "job-4", externalRef: "cj-4", bytesDone: 250, filesDone: 3 });

describe("copy jobs of an offload", () => {
  it("says why a good copy wasn't sent to Resolve, and tries again", async () => {
    const bridge = open();
    expect(await screen.findByText(/The copy is fine.*no shoot day/)).toBeTruthy();
    click("Try again");
    await vi.waitFor(() =>
      expect(bridge.api.request).toHaveBeenCalledWith(
        expect.objectContaining({ path: "/copy-jobs/cj-2/resolve", body: { send: true } }),
      ),
    );
  });

  it("retries a failed copy job, or one destination, when it ran here", async () => {
    const bridge = open([failedHere]);
    await screen.findByText("Transfer failed: destination disconnected.");
    const retries = await screen.findAllByRole("button", { name: "Retry" });
    expect(retries).toHaveLength(2);
    fireEvent.click(retries[0]);
    await vi.waitFor(() =>
      expect(bridge.copyd.retry).toHaveBeenCalledWith("cj-3", "job-3", undefined),
    );
    fireEvent.click(retries[1]);
    await vi.waitFor(() =>
      expect(bridge.copyd.retry).toHaveBeenCalledWith("cj-3", "job-3", "SHUTTLE_07"),
    );
  });

  it("offers no retry for a copy that ran on another workstation", async () => {
    open([]);
    await screen.findByText("Transfer failed: destination disconnected.");
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  });

  it("cancels one copy job, or the whole offload, with the copies running here", async () => {
    const bridge = open([copyingHere]);
    const block = within(await screen.findByRole("region", { name: "Camera card" }));
    expect(await block.findByText(/3 \/ 10 files .* 25%/)).toBeTruthy();
    fireEvent.click(block.getByRole("button", { name: "Cancel copy" }));
    await vi.waitFor(() => expect(bridge.copyd.cancelJob).toHaveBeenCalledWith("cj-4", ["job-4"]));
    click("Cancel offload"); // only o-4 can still be cancelled
    await vi.waitFor(() => expect(bridge.copyd.cancel).toHaveBeenCalledWith("o-4", ["job-4"]));
  });

  it("says safe to format only for a finished card with nothing left on the source", async () => {
    open();
    expect(await screen.findByText(/Copied files are secured · 2 files only/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "All" }));
    // A002 is done; B001's card was secured before, but it is being copied again.
    expect(await screen.findAllByText("Safe to format")).toHaveLength(1);
    expect(screen.getAllByText(/^Not safe to format/)).toHaveLength(2);
    expect(screen.getByText("2 files still wait for a copy job.")).toBeTruthy();
  });
});

describe("copying the rest of an offload", () => {
  it("lists only the waiting files and adds a copy job for them", async () => {
    const bridge = open();
    fireEvent.click(await screen.findByRole("button", { name: "Copy the rest…" }));
    click("Scan");
    expect(await screen.findByRole("checkbox", { name: "Select Docs" })).toBeTruthy();
    expect(screen.queryByRole("checkbox", { name: "Select A003" })).toBeNull();
    expect(screen.queryByText("Roll name")).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: "Select Docs" }));
    await choose("Tag", "document");
    await choose("Tag path", "documents");
    click("Tag selection");
    await goOn();
    fireEvent.click(await screen.findByRole("checkbox", { name: /^Locations/ }));
    await goOn();
    await goOn("Start copy");
    await vi.waitFor(() => expect(bridge.copyd.addJobs).toHaveBeenCalled());
    const [uuid, body] = vi.mocked(bridge.copyd.addJobs).mock.calls[0];
    expect(uuid).toBe("o-5");
    expect(body.tags).toEqual({ Docs: { asset_type: "document", path_templates: ["documents"] } });
    expect(body.jobs).toHaveLength(1);
    expect(bridge.copyd.register).not.toHaveBeenCalled();
  });
});

describe("copy queue", () => {
  it("shows the waiting copies in order and moves one up", async () => {
    const waiting = ["q-1", "q-2"].map((jobId) => job({ jobId, label: jobId, externalRef: "x" }));
    const bridge = open(waiting, ["q-1", "q-2"]);
    const up = await screen.findByRole<HTMLButtonElement>("button", { name: "Move q-1 up" });
    expect(up.disabled).toBe(true);
    click("Move q-2 up");
    await vi.waitFor(() => expect(bridge.copyd.moveJob).toHaveBeenCalledWith("q-2", "up"));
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
