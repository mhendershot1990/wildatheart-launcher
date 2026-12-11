import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "@/App";
import { installFakeBridge } from "@/test/fakeBridge";

afterEach(cleanup);

async function openRawMedia() {
  installFakeBridge();
  window.location.hash = "#/p/p-001/media";
  render(<App />);
  await screen.findByText("A001_C001_1201XQ");
}

const box = (clip: string) => screen.getByRole("checkbox", { name: `Select ${clip}` });
const header = () => screen.getByRole("checkbox", { name: "Select all shown" }) as HTMLInputElement;
const filterBox = () => screen.getByPlaceholderText(/^Filter/);
const text = (t: string) => expect(screen.getByText(t)).toBeTruthy();

describe("clip list selection", () => {
  it("toggles on click, selects a range on shift-click and toggles one on ⌘-click", async () => {
    await openRawMedia();
    fireEvent.click(screen.getByText("A001_C001_1201XQ"));
    text("1 selected");
    expect(header().indeterminate).toBe(true);
    fireEvent.click(box("A001_C003_1201XQ"), { shiftKey: true });
    text("3 selected");
    expect((box("A001_C002_1201XQ") as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByText("B001_C002_1201XQ"), { metaKey: true });
    text("4 selected");
    fireEvent.click(screen.getByText("A001_C002_1201XQ"), { metaKey: true });
    text("3 selected");
    expect((box("A001_C002_1201XQ") as HTMLInputElement).checked).toBe(false);
    expect(screen.getByRole("button", { name: "Request proxies for 3" })).toBeTruthy();
  });

  it("header checkbox selects every shown row, then none", async () => {
    await openRawMedia();
    expect(header().checked).toBe(false);
    expect(header().indeterminate).toBe(false);
    fireEvent.click(header());
    text("15 selected");
    expect(header().checked).toBe(true);
    fireEvent.click(header());
    text("0 selected");
  });

  it("keeps hidden rows selected while filtered; all/none act on shown rows", async () => {
    await openRawMedia();
    fireEvent.click(screen.getByText("A001_C001_1201XQ"));
    fireEvent.change(filterBox(), { target: { value: "b001*" } });
    text("Showing 3 of 15");
    text("1 selected");
    text("(1 hidden by filters)");
    fireEvent.click(screen.getByRole("button", { name: "Select all" }));
    text("4 selected");
    expect(header().checked).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "None" }));
    text("1 selected");
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    text("Showing 15 of 15");
    expect((box("A001_C001_1201XQ") as HTMLInputElement).checked).toBe(true);
  });

  it("shift-click ranges follow the filtered order", async () => {
    await openRawMedia();
    fireEvent.change(filterBox(), { target: { value: "C002" } });
    text("Showing 5 of 15");
    fireEvent.click(screen.getByText("A001_C002_1201XQ"));
    fireEvent.click(screen.getByText("A002_C002_1201XQ"), { shiftKey: true });
    text("3 selected");
    fireEvent.change(filterBox(), { target: { value: "" } });
    expect((box("A001_C003_1201XQ") as HTMLInputElement).checked).toBe(false);
    expect((box("B001_C002_1201XQ") as HTMLInputElement).checked).toBe(true);
  });

  it("filters by status facet and selects with ⌘A / clears with Esc", async () => {
    await openRawMedia();
    fireEvent.change(screen.getByRole("combobox", { name: "All statuses" }), {
      target: { value: "failed" },
    });
    text("Showing 3 of 15");
    const table = screen.getByRole("table").parentElement as HTMLElement;
    fireEvent.keyDown(table, { key: "a", metaKey: true });
    text("3 selected");
    fireEvent.keyDown(table, { key: "Escape" });
    text("0 selected");
  });

  it("opens a clip's details from its info button without selecting it", async () => {
    await openRawMedia();
    fireEvent.click(screen.getByRole("button", { name: "Details for A001_C001_1201XQ" }));
    text("0 selected");
    expect(screen.getAllByText("A001_C001_1201XQ").length).toBeGreaterThan(1);
  });
});
