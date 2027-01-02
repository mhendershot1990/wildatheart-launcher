import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { App } from "@/App";
import type { Choices, FieldChoice, PathChoice } from "@/api/copyChoices";
import { installFakeBridge } from "@/test/fakeBridge";
import { job } from "@/test/fixtures";

afterEach(cleanup);

const field = (key: string, more: Partial<FieldChoice> = {}): FieldChoice => ({
  key,
  label: key.toUpperCase(),
  kind: "text",
  choices: [],
  names_folder: false,
  known: [],
  ...more,
});
const path = (name: string | null, more: Partial<PathChoice> = {}): PathChoice => ({
  name,
  folder: "{episode.folder}/SCANS/{unit}/{reel}",
  required: ["unit", "reel"],
  shared: false,
  plain: true,
  needs_source: false,
  ...more,
});
const home = (id: string) => ({ id, name: id, folder: null });

const NOTHING: Choices = {
  homes_label: null,
  homes: [],
  types: [],
  locations: [],
  can_write: true,
  can_edit_paths: false,
};

// A made-up studio: the launcher must show whatever the server describes.
const CHOICES: Record<string, Choices> = {
  top: { ...NOTHING, homes_label: "Show", homes: [home("Northstar")] },
  Northstar: { ...NOTHING, homes_label: "Episode", homes: [home("Pilot")] },
  Pilot: {
    homes_label: null,
    homes: [],
    types: [
      {
        key: "scan",
        label: "Scans",
        location: "nas",
        made_from: [],
        fields: [field("unit"), field("reel", { names_folder: true })],
        paths: [path(null), path("Flat", { required: ["reel"], shared: true })],
        variables: [{ token: "unit", label: "Unit", plain: true }],
      },
      {
        key: "note",
        label: "Notes",
        location: "nas",
        made_from: [],
        fields: [],
        paths: [path(null)],
        variables: [],
      },
      {
        key: "cut",
        label: "Cuts",
        location: "cloud",
        made_from: [],
        fields: [],
        paths: [path(null, { plain: false })],
        variables: [],
      },
      {
        key: "small",
        label: "Small copies",
        location: "cloud",
        made_from: ["scan"],
        fields: [],
        paths: [path(null, { plain: false, needs_source: true, required: [] })],
        variables: [],
      },
    ],
    locations: [
      { key: "nas", label: "NAS", on_this_mac: false },
      { key: "cloud", label: "Cloud", on_this_mac: true },
      { key: "tape", label: "Tape", on_this_mac: false },
    ],
    can_write: true,
    can_edit_paths: true,
  },
};

function openShuttle(signedIn?: null) {
  const bridge = installFakeBridge(signedIn);
  const answer = bridge.api.request;
  bridge.api.request = vi.fn(async (req) =>
    req.path === "/choices"
      ? { ok: true as const, status: 200, data: CHOICES[String(req.query?.home ?? "top")] }
      : answer(req),
  );
  bridge.shell.chooseFolder = vi.fn(async () => "/Volumes/SHUTTLE");
  bridge.copies.folders = vi.fn(async () => ({
    isCard: false,
    folders: ["A001", "A002", "DOCS"].map((name) => `/Volumes/SHUTTLE/${name}`),
    looseFiles: 2,
  }));
  window.location.hash = "#/";
  render(<App />);
  return bridge;
}

const pick = async (label: string, value: string) =>
  fireEvent.change(await screen.findByLabelText(label), { target: { value } });

async function openRows() {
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
  return bridge;
}

it("fills in a shuttle's folders and copies the chosen ones", async () => {
  const bridge = await openRows();
  fireEvent.click(screen.getByRole("button", { name: "A001" }));
  fireEvent.click(screen.getByRole("button", { name: "A002" }));
  await pick("Asset type, A001", "scan");
  expect(screen.getAllByText("Fill in: UNIT")).toHaveLength(2);
  await pick("UNIT, A002", "main ");
  await vi.waitFor(() => expect(screen.getAllByText("/Volumes/NAS/x")).toHaveLength(2));
  fireEvent.click(screen.getByRole("button", { name: "Copy 2 of 3" }));

  const copy = (reel: string) => ({
    source: `/Volumes/SHUTTLE/${reel}`,
    home: "Pilot",
    type: "scan",
    pathName: null,
    location: null,
    fields: { unit: "main", reel },
    keepsName: false,
  });
  await vi.waitFor(() =>
    expect(bridge.copies.startOnServer).toHaveBeenCalledWith([copy("A001"), copy("A002")]),
  );
});

it("uses a path people made, and only asks for what that one needs", async () => {
  const bridge = await openRows();
  await pick("Asset type, A001", "scan");
  expect(screen.getByText("Fill in: UNIT")).toBeTruthy();
  await pick("Path, A001", "Flat");
  await pick("Copy to", "cloud");
  await screen.findByText("/Volumes/NAS/x");
  fireEvent.click(screen.getByRole("button", { name: "Copy 1 of 3" }));
  await vi.waitFor(() =>
    expect(bridge.copies.startOnServer).toHaveBeenCalledWith([
      expect.objectContaining({
        pathName: "Flat",
        location: "cloud",
        fields: { reel: "A001" },
        keepsName: true,
      }),
    ]),
  );
});

it("makes a path, shows where it goes, and uses it", async () => {
  const bridge = await openRows();
  const answer = bridge.api.request;
  bridge.api.request = vi.fn(async (req) => {
    if (req.path === "/path-preview") {
      const { folder } = req.body as { folder: string };
      return {
        ok: true as const,
        status: 200,
        data: { folder: folder.replace("{episode.folder}", "SHOW/E01"), shared: true },
      };
    }
    if (req.method !== "PUT") return answer(req);
    const { name } = req.body as { name: string };
    const [scan, ...others] = CHOICES.Pilot.types;
    const changed = { ...scan, paths: [...scan.paths, path(name, { required: [] })] };
    CHOICES.Pilot = { ...CHOICES.Pilot, types: [changed, ...others] };
    return { ok: true as const, status: 204, data: null };
  });
  await pick("Asset type, A001", "scan");
  await pick("Path, A001", "/new");
  const folder = screen.getByLabelText<HTMLInputElement>(/^Folder/);
  expect(folder.value).toBe("{episode.folder}/SCANS/{unit}/{reel}");
  fireEvent.change(folder, { target: { value: "{episode.folder}/B/" } });
  folder.setSelectionRange(19, 19);
  fireEvent.click(screen.getByRole("button", { name: "Unit" }));
  await screen.findByText("SHOW/E01/B/{unit}/A001");
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "By unit" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));

  await vi.waitFor(() =>
    expect(screen.getByLabelText<HTMLSelectElement>("Path, A001").value).toBe("By unit"),
  );
  expect(bridge.api.request).toHaveBeenCalledWith({
    method: "PUT",
    api: "v2",
    path: "/paths",
    body: { type: "scan", name: "By unit", folder: "{episode.folder}/B/{unit}", replaces: null },
  });
});

it("only shows a Path menu when there is something to choose", async () => {
  const { types, can_edit_paths } = CHOICES.Pilot;
  CHOICES.Pilot.can_edit_paths = false;
  CHOICES.Pilot.types = types.map((type) => ({ ...type, paths: [path(null)] }));
  await openRows();
  await pick("Asset type, A001", "scan");
  expect(screen.queryByLabelText("Path, A001")).toBeNull();
  Object.assign(CHOICES.Pilot, { types, can_edit_paths });
});

it("can't be ticked without signing in, and copying still works", async () => {
  openShuttle(null);
  await screen.findByText("Sign in to use it");
  expect(screen.getByLabelText<HTMLInputElement>("Server Management").disabled).toBe(true);
  expect(screen.getByText("Copy as")).toBeTruthy();
});

it("says when the server needs a newer Relay", async () => {
  const bridge = openShuttle();
  bridge.getVersion = async () => "0.0.9";
  cleanup();
  render(<App />);
  await screen.findByText("The server needs Relay 0.1.0 or newer");
  expect(screen.getByLabelText<HTMLInputElement>("Server Management").disabled).toBe(true);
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

it("keeps to what a copy can use", async () => {
  await openRows();
  const texts = (label: string) =>
    [...screen.getByLabelText<HTMLSelectElement>(label).options].map((option) => option.text);
  const types = texts("Asset type, A001");
  expect(types).toContain("Scans");
  expect(types).not.toContain("Cuts");
  expect(texts("Copy to")).toEqual(["NAS", "Cloud"]);
});

it("makes proxies of the rows that can have them, with the chosen preset", async () => {
  const bridge = await openRows();
  expect(screen.queryByText(/when the copy is done/)).toBeNull();
  await pick("Asset type, DOCS", "note");
  await pick("Asset type, A001", "scan");
  await pick("UNIT, A001", "main");
  await vi.waitFor(() => expect(screen.getAllByText("/Volumes/NAS/x")).toHaveLength(2));
  fireEvent.click(await screen.findByLabelText("Make small copies when the copy is done"));
  const copy = screen.getByRole<HTMLButtonElement>("button", { name: "Copy 2 of 3" });
  expect(copy.disabled).toBe(true);
  await pick("Render preset", "Large");
  await vi.waitFor(() => expect(copy.disabled).toBe(false));
  await pick("Resolve project", " ");
  expect(copy.disabled).toBe(true);
  await pick("Resolve project", "Retreat proxies");
  fireEvent.click(copy);
  const proxies = {
    type: "small",
    label: "Small copies",
    preset: "Large",
    project: "Retreat proxies",
  };
  await vi.waitFor(() => expect(bridge.copies.startOnServer).toHaveBeenCalled());
  const [asks] = vi.mocked(bridge.copies.startOnServer).mock.calls[0];
  expect(asks.map((ask) => ask.proxies)).toEqual([proxies, undefined]);
});

it("says why this Mac can't make proxies", async () => {
  const bridge = await openRows();
  bridge.copies.proxySetup = vi.fn(async () => ({ presets: [], problem: "No Resolve here." }));
  await pick("Asset type, A001", "scan");
  await screen.findByText("No Resolve here.");
  const box = screen.getByLabelText<HTMLInputElement>("Make small copies when the copy is done");
  expect(box.disabled).toBe(true);
});

it("says why proxies weren't made, and tries again", async () => {
  const bridge = openShuttle();
  const proxies = { type: "small", label: "Small copies", preset: "Large" };
  const copied = job({ state: "completed", metadata: { server: { proxies } } });
  bridge.copies.list = vi.fn(async () => [copied]);
  bridge.copies.proxyState = vi.fn(async () => ({
    state: "failed" as const,
    problem: "C1: Resolve says: Failed.",
  }));
  cleanup();
  render(<App />);
  await screen.findByText("Small copies: not all made. C1: Resolve says: Failed.");
  fireEvent.click(screen.getByText("Try again"));
  await vi.waitFor(() => expect(bridge.copies.makeAgain).toHaveBeenCalledWith("job-9"));
});
