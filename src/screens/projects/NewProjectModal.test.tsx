import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "@/App";
import type { ProjectField } from "@/api/types";
import { AddShootDay } from "@/screens/offload/QuickAdd";
import { installFakeBridge } from "@/test/fakeBridge";
import { projectFields, shootDays } from "@/test/fixtures/projects";

afterEach(cleanup);

const posts = (bridge: ReturnType<typeof installFakeBridge>, path: string) =>
  vi
    .mocked(bridge.api.request)
    .mock.calls.map(([r]) => r)
    .filter((r) => r.method === "POST" && r.path === path);

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

/** Presses Create project once the folder has been checked. */
async function press() {
  const button = screen.getByRole<HTMLButtonElement>("button", { name: "Create project" });
  await waitFor(() => expect(button.disabled).toBe(false), { timeout: 4000 });
  fireEvent.click(button);
}

async function openBlank(setup?: (bridge: ReturnType<typeof installFakeBridge>) => void) {
  const bridge = installFakeBridge();
  setup?.(bridge);
  window.location.hash = "#/projects";
  render(<App />);
  fireEvent.click(await screen.findByRole("button", { name: "New project" }));
  await screen.findByLabelText("Program");
  return bridge;
}

const editor: ProjectField = {
  ...projectFields[1],
  uuid: "f-editor",
  key: "editor",
  label: "Editor",
  field_type: "text",
  pattern: "[A-Za-z0-9]+(-[A-Za-z0-9]+)*",
};

/** Adds a text question to the project fields. */
const withField = (field: ProjectField) => (bridge: ReturnType<typeof installFakeBridge>) => {
  const real = vi.mocked(bridge.api.request).getMockImplementation()!;
  vi.mocked(bridge.api.request).mockImplementation(async (req) =>
    req.path === "/project-fields"
      ? { ok: true, status: 200, data: [...projectFields, field] }
      : real(req),
  );
};

async function openModal(setup?: (bridge: ReturnType<typeof installFakeBridge>) => void) {
  const bridge = await openBlank(setup);
  type("Project code", "WAH-042");
  type("Project name", "Grace interview");
  return bridge;
}

describe("New project", () => {
  it("asks for the admin-defined project fields and sends them", async () => {
    const bridge = await openModal();
    type("Program", "WAHR");
    type("Publish date", "2026-03-01");
    await press();
    await waitFor(() => expect(posts(bridge, "/projects")).toHaveLength(1));
    const body = posts(bridge, "/projects")[0].body as Record<string, unknown>;
    expect(body.fields).toEqual({ program: "WAHR", publish_date: "2026-03-01" });
  });

  it("asks only the name and required fields up front", async () => {
    await openBlank(withField({ ...editor, required: false }));
    const all = [
      ...screen.getByLabelText("Program").closest("div")!.querySelectorAll("[aria-label]"),
    ];
    const front = all.filter((el) => !el.closest("details")).map((el) => el.ariaLabel);
    expect(front).toEqual(["Program", "Project name", "Publish date"]);
    expect(screen.getByLabelText("Editor").closest("details")?.open).toBe(false);
  });

  it("offers Program options under their category, with display names", async () => {
    await openModal();
    const select = screen.getByLabelText("Program");
    const groups = [...select.querySelectorAll("optgroup")].map((g) => ({
      label: g.label,
      options: [...g.querySelectorAll("option")].map((o) => o.textContent),
    }));
    expect(groups).toEqual([
      { label: "Events", options: ["Wild at Heart Retreat (WAHR)"] },
      { label: "Podcasts", options: ["CAP"] },
    ]);
  });

  it("won't create until required fields are filled and valid", async () => {
    const bridge = await openModal(withField(editor));
    type("Editor", "???");
    await press();
    expect(await screen.findAllByText("Required")).toHaveLength(2);
    expect(screen.getByText(/Doesn't fit the format/)).toBeTruthy();
    expect(posts(bridge, "/projects")).toHaveLength(0);
  });
});

describe("New project folder preview", () => {
  it("says what's missing, then shows where the project will be filed", async () => {
    await openBlank();
    expect(await screen.findByText(/Fill in Program, Publish date, Project name/)).toBeTruthy();
    type("Project code", "WAHR-Spring-Retreat");
    type("Program", "WAHR");
    type("Publish date", "2026-03-14");
    const folder = await screen.findByLabelText("Project folder", {}, { timeout: 2000 });
    expect(folder.textContent).toBe(
      "Production NAS / 01_EVENTS/WAHR/2026/2026-03-14_WAHR-Spring-Retreat",
    );
  });
});

describe("New project suggested code", () => {
  const code = () => screen.getByLabelText<HTMLInputElement>(/^Project code/);
  const SUGGESTED = "Filled in for you.";

  it("fills in the server's suggestion and follows Program", async () => {
    await openBlank();
    expect(code().value).toBe("");
    type("Program", "WAHR");
    await waitFor(() => expect(code().value).toBe("WAHR-2026-001"), { timeout: 4000 });
    expect(screen.getByText(SUGGESTED)).toBeTruthy();
    type("Program", "CAP");
    await waitFor(() => expect(code().value).toBe("CAP-2026-001"), { timeout: 4000 });
  });

  it("keeps a code the user edits, and follows again once it's cleared", async () => {
    const bridge = await openBlank();
    type("Program", "WAHR");
    await waitFor(() => expect(code().value).toBe("WAHR-2026-001"), { timeout: 4000 });
    fireEvent.change(code(), { target: { value: "WAHR-2026-001B" } });
    expect(screen.queryByText(SUGGESTED)).toBeNull();
    type("Program", "CAP");
    await waitFor(
      () =>
        expect(posts(bridge, "/projects/folder-preview").at(-1)?.body).toMatchObject({
          fields: { program: "CAP" },
        }),
      { timeout: 4000 },
    );
    expect(code().value).toBe("WAHR-2026-001B");
    fireEvent.change(code(), { target: { value: "" } });
    await waitFor(() => expect(code().value).toBe("CAP-2026-001"), { timeout: 4000 });
  });

  it("creates the project with the suggested code", async () => {
    const bridge = await openBlank();
    type("Project name", "Grace interview");
    type("Program", "CAP");
    type("Publish date", "2026-03-01");
    await waitFor(() => expect(code().value).toBe("CAP-2026-001"), { timeout: 4000 });
    await press();
    await waitFor(() => expect(posts(bridge, "/projects")).toHaveLength(1));
    expect(posts(bridge, "/projects")[0].body).toMatchObject({ code: "CAP-2026-001" });
  });
});

describe("New project without a code template", () => {
  const withoutTemplate = (bridge: ReturnType<typeof installFakeBridge>) => {
    const real = vi.mocked(bridge.api.request).getMockImplementation()!;
    vi.mocked(bridge.api.request).mockImplementation(async (req) => {
      const result = await real(req);
      if (req.path !== "/projects/folder-preview" || !result.ok) return result;
      return { ...result, data: { ...(result.data as object), suggested_code: null } };
    });
  };

  it("makes the code from the program and the name", async () => {
    const bridge = await openBlank(withoutTemplate);
    type("Project name", "Men's Retreat");
    type("Program", "WAHR");
    type("Publish date", "2026-03-01");
    await press();
    await waitFor(() => expect(posts(bridge, "/projects")).toHaveLength(1));
    expect(posts(bridge, "/projects")[0].body).toMatchObject({
      code: "WAHR-Mens-Retreat",
      name: "Men's Retreat",
    });
  });

  it("cleans up a text answer to fit its format", async () => {
    await openBlank(withField(editor));
    type("Editor", "Pat O'Neil");
    expect(screen.getByText("Saved as Pat-ONeil")).toBeTruthy();
  });

  it("opens More options when something in there stops it", async () => {
    const bridge = await openBlank(withoutTemplate);
    type("Project name", "Grace");
    type("Program", "WAHR");
    type("Publish date", "2026-03-01");
    type("Required copies", "0");
    const options = screen.getByLabelText("Required copies").closest("details")!;
    expect(options.open).toBe(false);
    await press();
    expect(options.open).toBe(true);
    expect(posts(bridge, "/projects")).toHaveLength(0);
  });
});

describe("New project folder preview on an older server", () => {
  it("says the server needs updating when it has no folder preview", async () => {
    await openModal((bridge) => {
      const real = vi.mocked(bridge.api.request).getMockImplementation()!;
      vi.mocked(bridge.api.request).mockImplementation(async (req) =>
        req.path === "/projects/folder-preview"
          ? { ok: false, status: 404, error: { code: "not_found", message: "Not Found" } }
          : real(req),
      );
    });
    expect(
      await screen.findByText(
        /This server doesn't have the folder preview yet/,
        {},
        { timeout: 2000 },
      ),
    ).toBeTruthy();
  });
});

describe("Add shoot day", () => {
  function renderAdd() {
    const bridge = installFakeBridge();
    const onAdded = vi.fn();
    const client = new QueryClient();
    render(
      <QueryClientProvider client={client}>
        <AddShootDay project="p-001" days={shootDays} onAdded={onAdded} />
      </QueryClientProvider>,
    );
    return { bridge, onAdded };
  }

  it("sends an optional label for {session}", async () => {
    const { bridge, onAdded } = renderAdd();
    type("New shoot day label", "INTERVIEW B");
    fireEvent.click(screen.getByRole("button", { name: /Day 4/ }));
    await waitFor(() => expect(onAdded).toHaveBeenCalled());
    const body = posts(bridge, "/projects/p-001/shoot-days")[0].body as Record<string, unknown>;
    expect(body).toMatchObject({ day_number: 4, label: "INTERVIEW B" });
  });

  it("refuses a label that can't be a folder name", () => {
    renderAdd();
    type("New shoot day label", "bad/label");
    expect(screen.getByRole<HTMLButtonElement>("button", { name: /Day 4/ }).disabled).toBe(true);
  });
});
