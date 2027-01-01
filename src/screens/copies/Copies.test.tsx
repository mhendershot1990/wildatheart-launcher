import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { App } from "@/App";
import { emitCopyd, installFakeBridge } from "@/test/fakeBridge";
import { job } from "@/test/fixtures/offload";

afterEach(cleanup);

const NAS = { id: "d1", rootPath: "/Volumes/NAS/A002", status: "completed" };

it("copies a folder without signing in", async () => {
  const bridge = installFakeBridge(null);
  bridge.shell.chooseFolder = vi
    .fn()
    .mockResolvedValueOnce("/Volumes/A002")
    .mockResolvedValueOnce("/Volumes/NAS");
  window.location.hash = "#/";
  render(<App />);
  fireEvent.click(await screen.findByText("Copy without a server"));
  fireEvent.click(await screen.findByText("Choose a card or folder…"));
  await screen.findByDisplayValue("A002");
  fireEvent.click(screen.getByText("Choose a folder…"));
  await screen.findByText("/Volumes/NAS/A002");
  fireEvent.click(screen.getByRole("button", { name: "Copy" }));
  await vi.waitFor(() =>
    expect(bridge.copies.start).toHaveBeenCalledWith({
      source: "/Volumes/A002",
      name: "A002",
      destinations: ["/Volumes/NAS"],
    }),
  );
});

it("shows a copy's progress, then its verified backups and what went wrong", async () => {
  const bridge = installFakeBridge(null);
  const list = vi.fn(async () => [job({ label: "A002", destinations: [NAS] })]);
  bridge.copies.list = list;
  bridge.copies.result = vi.fn(async () => ({
    backups: [{ path: NAS.rootPath, files: 10, verified: 9 }],
    files: [
      { path: "C001.braw", size: 5, problem: "read error" },
      { path: "C002.####.arx", size: 5, frames: "1-5,7,10-11" },
    ],
    hidden: 0,
  }));
  window.location.hash = "#/copy";
  render(<App />);
  await screen.findAllByText("Copying, 0 of 10");
  emitCopyd({ event: "progress", jobId: "job-9", filesDone: 4, bytesDone: 400 });
  await screen.findAllByText("Copying, 4 of 10");

  list.mockResolvedValue([job({ label: "A002", destinations: [NAS], state: "failed" })]);
  emitCopyd({ event: "jobState", jobId: "job-9", state: "failed" });
  expect(await screen.findByText(/9 of 10 files verified/)).toBeTruthy();
  expect(screen.getByText("read error")).toBeTruthy();
  expect(screen.getByText("8 frames, 1 to 11, missing 6, 8 to 9")).toBeTruthy();
  fireEvent.click(screen.getByText("Copy what's missing"));
  expect(bridge.copies.retry).toHaveBeenCalledWith("job-9");
});
