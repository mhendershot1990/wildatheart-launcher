import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "@/App";
import { installFakeBridge } from "@/test/fakeBridge";

afterEach(cleanup);

describe("proxies and the new job modal", () => {
  it("passes a shift-selected range into the job modal, where it can be refined", async () => {
    installFakeBridge();
    window.location.hash = "#/p/p-001/proxies";
    render(<App />);
    fireEvent.click(await screen.findByText("A001_C001_1201XQ"));
    fireEvent.click(screen.getByText("B001_C003_1201XQ"), { shiftKey: true });
    expect(screen.getByText("6 selected")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Render 6 clips" }));

    const modal = within(screen.getByText("New transcode job").closest(".fixed") as HTMLElement);
    expect(modal.getByRole("option", { name: "Choose clips (6 selected)" })).toBeTruthy();
    expect(modal.getByRole("button", { name: "Queue 6 clips" })).toBeTruthy();
    fireEvent.change(modal.getByPlaceholderText(/^Filter/), { target: { value: "B001" } });
    expect(modal.getByText("Showing 3 of 15")).toBeTruthy();
    expect(modal.getByText("(3 hidden by filters)")).toBeTruthy();
    fireEvent.click(modal.getByRole("button", { name: "None" }));
    expect(modal.getByRole("button", { name: "Queue 3 clips" })).toBeTruthy();
    fireEvent.change(modal.getByRole("combobox", { name: "All rolls" }), {
      target: { value: "C001" },
    });
    expect(modal.getByText("Showing 0 of 15")).toBeTruthy();
  });
});
