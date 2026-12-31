import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { App } from "@/App";
import { installFakeBridge } from "@/test/fakeBridge";
import { job } from "@/test/fixtures/offload";

afterEach(cleanup);

it("copies a roll into a project and shows what the server has", async () => {
  const bridge = installFakeBridge();
  const metadata = { roll: { home: "a-1" } };
  bridge.copyd.jobs = vi.fn(async () => [job({ label: "A002", state: "completed", metadata })]);
  bridge.rolls.results = vi.fn(async () => [{ jobId: "job-9", clips: 22 }]);
  bridge.shell.chooseFolder = async () => "/Volumes/CARD/A002";
  window.location.hash = "#/test-roll";
  render(<App />);

  await screen.findByText("Men's Retreat (WAHR_Mens-Retreat)");
  fireEvent.change(screen.getByLabelText("Project"), { target: { value: "a-1" } });
  fireEvent.click(screen.getByText("Choose the roll…"));
  await screen.findByDisplayValue("A002");
  fireEvent.click(screen.getByText("Copy and record"));

  await vi.waitFor(() =>
    expect(bridge.rolls.start).toHaveBeenCalledWith({
      source: "/Volumes/CARD/A002",
      home: "a-1",
      fields: { day: "01", session: "", camera: "", roll: "A002" },
    }),
  );
  expect(await screen.findByText("22 clips recorded on the server")).toBeTruthy();
});
