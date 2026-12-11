import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "@/App";
import { emitCopyd, installFakeBridge } from "@/test/fakeBridge";
import { job } from "@/test/fixtures/offload";

afterEach(cleanup);

function open(hash: string) {
  const bridge = installFakeBridge();
  window.location.hash = hash;
  render(<App />);
  return bridge;
}

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

describe("offload wizard", () => {
  it("scans, registers, previews the plan, starts and follows the copy", async () => {
    const bridge = open("#/p/p-001/volumes");
    bridge.copyd.jobs = vi.fn(async () => [job({ bytesDone: 0 })]);
    fireEvent.click(await screen.findByRole("button", { name: "Offload…" }));
    expect(await screen.findByRole("heading", { name: "Offload A003" })).toBeTruthy();
    click("Continue");
    // Destinations: the NAS (this workstation has the project's storage root mounted) + a shuttle.
    fireEvent.click(await screen.findByRole("checkbox", { name: /^NAS/ }));
    click("Scan and register");

    expect(await screen.findByText("8 to copy · 0 indexed in place · 2 skipped")).toBeTruthy();
    expect(bridge.copyd.scan).toHaveBeenCalledWith("/Volumes/A003");
    expect(bridge.copyd.register).toHaveBeenCalledWith(
      expect.objectContaining({
        project: "p-001",
        roll_name: "A003",
        source_root: "/Volumes/A003",
        destinations: [{ label: "NAS", kind: "nas" }],
      }),
      expect.objectContaining({ fileCount: 10 }),
    );
    expect(bridge.copyd.start).not.toHaveBeenCalled();

    click("Start copy");
    expect(await screen.findByText(/0 \/ 10 files/)).toBeTruthy();
    // Progress events patch the job in place. Re-emit until a refetch started by the start
    // itself has landed (a later event always wins, as with the real helper's stream).
    await vi.waitFor(() => {
      act(() => emitCopyd({ event: "progress", jobId: "job-9", bytesDone: 400, filesDone: 4 }));
      expect(screen.getByText(/4 \/ 10 files .* 40%/)).toBeTruthy();
    });
  });

  it("shows why registration failed and stays on the form", async () => {
    const bridge = open("#/p/p-001/volumes");
    bridge.copyd.register = vi.fn(async () => {
      throw new Error("Registering the offload: Send X-WAH-Workstation with offloads.");
    });
    fireEvent.click(await screen.findByRole("button", { name: "Offload…" }));
    click("Continue");
    fireEvent.click(await screen.findByRole("checkbox", { name: /^NAS/ }));
    click("Scan and register");
    expect(await screen.findByText(/Send X-WAH-Workstation/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Scan and register" })).toBeTruthy();
  });

  it("discarding the preview cancels the pending offload on the server", async () => {
    const bridge = open("#/p/p-001/volumes");
    fireEvent.click(await screen.findByRole("button", { name: "Offload…" }));
    click("Continue");
    fireEvent.click(await screen.findByRole("checkbox", { name: /^NAS/ }));
    click("Scan and register");
    fireEvent.click(await screen.findByRole("button", { name: "Discard" }));
    await vi.waitFor(() =>
      expect(bridge.api.request).toHaveBeenCalledWith(
        expect.objectContaining({ method: "POST", path: "/offloads/o-9/cancel" }),
      ),
    );
  });

  it("explains a copy engine that isn't running", async () => {
    const bridge = installFakeBridge();
    bridge.copyd.status = vi.fn(async () => ({
      ...(await import("@/test/fakeBridge")).engineReady,
      helper: "unavailable" as const,
      error: "wah-copyd not found (looked in /x)",
    }));
    window.location.hash = "#/p/p-001/volumes";
    render(<App />);
    expect(await screen.findByText(/copy engine isn't running/)).toBeTruthy();
    expect(screen.getByText("wah-copyd not found (looked in /x)")).toBeTruthy();
  });
});

describe("offload wizard roll details", () => {
  it("adds a camera and shoot day inline and registers the roll with them", async () => {
    const bridge = open("#/p/p-001/volumes");
    fireEvent.click(await screen.findByRole("button", { name: "Offload…" }));
    fireEvent.change(await screen.findByLabelText("New camera label"), { target: { value: "Z" } });
    click(/Camera$/);
    click(/^Day \d+ \(today\)$/);
    await vi.waitFor(() =>
      expect(bridge.api.request).toHaveBeenCalledWith(
        expect.objectContaining({
          method: "POST",
          path: "/projects/p-001/cameras",
          body: { label: "Z" },
        }),
      ),
    );
    await vi.waitFor(() =>
      expect(bridge.api.request).toHaveBeenCalledWith(
        expect.objectContaining({ method: "POST", path: "/projects/p-001/shoot-days" }),
      ),
    );
    click("Continue");
    fireEvent.click(await screen.findByRole("checkbox", { name: /^NAS/ }));
    click("Scan and register");
    await vi.waitFor(() =>
      expect(bridge.copyd.register).toHaveBeenCalledWith(
        expect.objectContaining({ camera_uuid: "c-new", shoot_day_uuid: "sd-new" }),
        expect.anything(),
      ),
    );
  });
});

describe("offloads", () => {
  it("retries a failed offload, or one destination, through the copy engine", async () => {
    const bridge = open("#/p/p-001/offloads");
    await screen.findByText("Transfer failed: destination disconnected.");
    const retries = screen.getAllByRole("button", { name: "Retry" });
    fireEvent.click(retries[0]);
    await vi.waitFor(() =>
      expect(bridge.copyd.retry).toHaveBeenCalledWith("o-3", "job-3", undefined),
    );
    fireEvent.click(retries[1]);
    await vi.waitFor(() =>
      expect(bridge.copyd.retry).toHaveBeenCalledWith("o-3", "job-3", "SHUTTLE_07"),
    );
  });

  it("cancels the local copy jobs with the offload and shows their progress", async () => {
    const bridge = installFakeBridge();
    bridge.copyd.jobs = vi.fn(async () => [
      job({ jobId: "job-3", externalRef: "o-3", bytesDone: 250, filesDone: 3 }),
    ]);
    window.location.hash = "#/p/p-001/offloads";
    render(<App />);
    expect(await screen.findByText(/3 \/ 10 files .* 25%/)).toBeTruthy();
    click("Cancel");
    await vi.waitFor(() => expect(bridge.copyd.cancel).toHaveBeenCalledWith("o-3", ["job-3"]));
  });
});
