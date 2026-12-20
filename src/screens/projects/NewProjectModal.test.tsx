import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "@/App";
import { AddShootDay } from "@/screens/offload/QuickAdd";
import { installFakeBridge } from "@/test/fakeBridge";
import { shootDays } from "@/test/fixtures/projects";

afterEach(cleanup);

const posts = (bridge: ReturnType<typeof installFakeBridge>, path: string) =>
  vi
    .mocked(bridge.api.request)
    .mock.calls.map(([r]) => r)
    .filter((r) => r.method === "POST" && r.path === path);

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

async function openModal() {
  const bridge = installFakeBridge();
  window.location.hash = "#/projects";
  render(<App />);
  fireEvent.click(await screen.findByRole("button", { name: "New project" }));
  await screen.findByLabelText("Program");
  type("Code", "WAH-042");
  type("Name", "Grace interview");
  return bridge;
}

describe("New project", () => {
  it("asks for the admin-defined project fields and sends them", async () => {
    const bridge = await openModal();
    expect(screen.queryByText("Destination template")).toBeNull();
    type("Program", "WAHR");
    type("Publish date", "2026-03-01");
    type("Short title", "Grace-Interview");
    fireEvent.click(screen.getByRole("button", { name: "Create project" }));
    await waitFor(() => expect(posts(bridge, "/projects")).toHaveLength(1));
    const body = posts(bridge, "/projects")[0].body as Record<string, unknown>;
    expect(body.fields).toEqual({
      program: "WAHR",
      publish_date: "2026-03-01",
      short_title: "Grace-Interview",
    });
    expect(body).not.toHaveProperty("destination_template");
  });

  it("won't create until required fields are filled and valid", async () => {
    const bridge = await openModal();
    type("Short title", "has spaces");
    fireEvent.click(screen.getByRole("button", { name: "Create project" }));
    expect(await screen.findAllByText("Required")).toHaveLength(2);
    expect(screen.getByText(/Must match/)).toBeTruthy();
    expect(posts(bridge, "/projects")).toHaveLength(0);
  });
});

describe("New project folder preview", () => {
  it("says what's missing, then shows where the project will be filed", async () => {
    await openModal();
    expect(await screen.findByText(/Fill in Program, Publish date, Short title/)).toBeTruthy();
    type("Program", "WAHR");
    type("Publish date", "2026-03-14");
    type("Short title", "Spring-Retreat");
    const folder = await screen.findByLabelText("Project folder", {}, { timeout: 2000 });
    expect(folder.textContent).toBe(
      "Production NAS / 01_EVENTS/WAHR/2026/2026-03-14_WAHR_Spring-Retreat",
    );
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
