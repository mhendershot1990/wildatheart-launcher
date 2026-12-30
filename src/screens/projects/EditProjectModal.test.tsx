import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "@/App";
import type { Project } from "@/api/types";
import { installFakeBridge } from "@/test/fakeBridge";
import { projects } from "@/test/fixtures/projects";

afterEach(cleanup);

const FOLDER = "01_EVENTS/WAHR/2026/2026-03-14_WAHR_Spring-Retreat";

const filed: Partial<Project> = {
  fields: { program: "WAHR", publish_date: "2026-03-14", short_title: "Spring-Retreat" },
  root_path: FOLDER,
  version: 4,
};

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

const patches = (bridge: ReturnType<typeof installFakeBridge>) =>
  vi
    .mocked(bridge.api.request)
    .mock.calls.map(([r]) => r)
    .filter((r) => r.method === "PATCH");

/** Opens Edit project from the title bar's project switcher, for p-001 with `extra`. */
async function openEdit(extra: Partial<Project> = {}) {
  const bridge = installFakeBridge();
  const real = vi.mocked(bridge.api.request).getMockImplementation()!;
  const list = projects.map((p) => (p.uuid === "p-001" ? { ...p, ...filed, ...extra } : p));
  vi.mocked(bridge.api.request).mockImplementation(async (req) =>
    req.method === "GET" && req.path === "/projects"
      ? { ok: true, status: 200, data: { items: list, next_cursor: null } }
      : real(req),
  );
  window.location.hash = "#/p/p-001/media";
  render(<App />);
  fireEvent.click(await screen.findByRole("button", { name: /Northern Lights/ }));
  fireEvent.click(await screen.findByRole("button", { name: /Edit project/ }));
  await screen.findByLabelText("Program");
  return bridge;
}

describe("Edit project", () => {
  it("is prefilled from the project", async () => {
    await openEdit();
    expect(screen.getByLabelText<HTMLInputElement>("Project code").value).toBe("WAH-2026-014");
    expect(screen.getByLabelText<HTMLInputElement>("Project name").value).toBe("Northern Lights");
    expect(screen.getByLabelText<HTMLSelectElement>("Program").value).toBe("WAHR");
    expect(screen.getByLabelText<HTMLInputElement>("Short title").value).toBe("Spring-Retreat");
  });

  it("sends only the changed keys, with the project's version", async () => {
    const bridge = await openEdit();
    const save = screen.getByRole<HTMLButtonElement>("button", { name: "Save changes" });
    expect(save.disabled).toBe(true);
    type("Project name", "Northern Lights II");
    type("Short title", "Spring-Retreat-II");
    fireEvent.click(save);
    await waitFor(() => expect(patches(bridge)).toHaveLength(1));
    const req = patches(bridge)[0];
    expect(req.path).toBe("/projects/p-001");
    expect(req.ifMatch).toBe(4);
    expect(req.body).toEqual({
      name: "Northern Lights II",
      fields: { short_title: "Spring-Retreat-II" },
    });
  });

  it("shows where the folder moves to while the project has no files", async () => {
    await openEdit();
    expect(await screen.findByText("Folder stays at", {}, { timeout: 2000 })).toBeTruthy();
    expect(screen.queryByText(/Another project already uses/)).toBeNull();
    type("Short title", "Autumn-Retreat");
    expect(await screen.findByText("Folder moves to", {}, { timeout: 2000 })).toBeTruthy();
    expect(screen.getByLabelText("Project folder").textContent).toContain(
      "2026-03-14_WAHR_Autumn-Retreat",
    );
  });

  it("locks the code once the project has files and says the folder stays put", async () => {
    await openEdit({ has_files: true });
    expect(screen.getByLabelText<HTMLInputElement>(/^Project code/).disabled).toBe(true);
    expect(screen.getByText("Locked: this project already has files.")).toBeTruthy();
    expect(screen.getByText(/so the folder stays at/).textContent).toContain(FOLDER);
    expect(screen.queryByLabelText("Project folder")).toBeNull();
  });
});
