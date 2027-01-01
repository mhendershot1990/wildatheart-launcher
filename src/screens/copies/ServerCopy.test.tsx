import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { App } from "@/App";
import type { CopyChoices, FieldChoice } from "@/api/copyChoices";
import { installFakeBridge } from "@/test/fakeBridge";
import { job } from "@/test/fixtures/offload";

afterEach(cleanup);

const field = (key: string, more: Partial<FieldChoice> = {}): FieldChoice => ({
  key,
  label: key.toUpperCase(),
  kind: "text",
  choices: [],
  required: true,
  names_folder: false,
  known: [],
  ...more,
});
const home = (id: string) => ({ id, name: id, folder: null });

// A made-up studio: the launcher must show whatever the server describes.
const CHOICES: Record<string, CopyChoices> = {
  top: { homes_label: "Show", homes: [home("Northstar")], types: [] },
  Northstar: { homes_label: "Episode", homes: [home("Pilot")], types: [] },
  Pilot: {
    homes_label: null,
    homes: [],
    types: [
      {
        key: "scan",
        label: "Scans",
        fields: [field("unit"), field("reel", { names_folder: true })],
      },
      { key: "note", label: "Notes", fields: [] },
    ],
  },
};

function openShuttle(signedIn?: null) {
  const bridge = installFakeBridge(signedIn);
  const answer = bridge.api.request;
  bridge.api.request = vi.fn(async (req) =>
    req.path === "/copy-choices"
      ? { ok: true as const, status: 200, data: CHOICES[String(req.query?.home ?? "top")] }
      : answer(req),
  );
  bridge.shell.chooseFolder = vi.fn(async () => "/Volumes/SHUTTLE");
  bridge.copies.folders = vi.fn(async () => ({
    isCard: false,
    folders: ["A001", "A002", "DOCS"].map((name) => `/Volumes/SHUTTLE/${name}`),
    looseFiles: 2,
  }));
  window.location.hash = "#/copy";
  render(<App />);
  return bridge;
}

const pick = async (label: string, value: string) =>
  fireEvent.change(await screen.findByLabelText(label), { target: { value } });

it("fills in a shuttle's folders and copies the chosen ones", async () => {
  const bridge = openShuttle();
  const box = await screen.findByLabelText<HTMLInputElement>("Server Management");
  await vi.waitFor(() => expect(box.disabled).toBe(false));
  fireEvent.click(box);
  fireEvent.click(screen.getByText("Choose a card or folder…"));
  await screen.findByRole("option", { name: "Northstar" });
  await pick("Show", "Northstar");
  await screen.findByRole("option", { name: "Pilot" });
  await pick("Episode", "Pilot");
  await screen.findByText(/2 files aren't in a folder/);

  fireEvent.click(screen.getByRole("button", { name: "A001" }));
  fireEvent.click(screen.getByRole("button", { name: "A002" }));
  await pick("What it is, A001", "scan");
  expect(screen.getAllByText("Fill in: UNIT")).toHaveLength(2);
  await pick("UNIT, A002", "main ");
  await vi.waitFor(() => expect(screen.getAllByText("/Volumes/NAS/x")).toHaveLength(2));
  fireEvent.click(screen.getByRole("button", { name: "Copy 2 of 3" }));

  const copy = (reel: string) => ({
    source: `/Volumes/SHUTTLE/${reel}`,
    home: "Pilot",
    type: "scan",
    fields: { unit: "main", reel },
    keepsName: false,
  });
  await vi.waitFor(() =>
    expect(bridge.copies.startOnServer).toHaveBeenCalledWith([copy("A001"), copy("A002")]),
  );
});

it("can't be ticked without signing in, and copying still works", async () => {
  openShuttle(null);
  await screen.findByText("Sign in to use it");
  expect(screen.getByLabelText<HTMLInputElement>("Server Management").disabled).toBe(true);
  expect(screen.getByText("Copy as")).toBeTruthy();
});

it("says why a copy isn't on the server, and sends it again", async () => {
  const bridge = openShuttle();
  bridge.copies.list = vi.fn(async () => [job({ state: "completed" })]);
  bridge.copies.registration = vi.fn(async () => ({
    state: "refused" as const,
    problem: "C1: no such type",
  }));
  cleanup();
  render(<App />);
  await screen.findByText("Not on the server. C1: no such type");
  fireEvent.click(screen.getByText("Send again"));
  await vi.waitFor(() => expect(bridge.copies.registerAgain).toHaveBeenCalledWith("job-9"));
});
