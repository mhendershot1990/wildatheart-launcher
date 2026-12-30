import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "./App";
import { installFakeBridge } from "./test/fakeBridge";

const ROUTES: Array<[string, string, string]> = [
  ["#/projects", "Projects", "Northern Lights"],
  ["#/p/p-001/media", "Raw media", "A001_C001_1201XQ"],
  ["#/p/p-001/proxies", "Proxies", "no audio match"],
  ["#/p/p-001/volumes", "Volumes", "SHUTTLE_07"],
  ["#/p/p-001/offloads", "Offloads", "Transfer failed: destination disconnected."],
  ["#/p/p-001/jobs", "Transcode jobs", "This workstation"],
  ["#/settings", "Settings", "Can run Resolve jobs"],
];

afterEach(cleanup);

describe("App", () => {
  it("shows the login screen when there is no stored session", async () => {
    installFakeBridge(null);
    render(<App />);
    expect(await screen.findByRole("button", { name: "Sign in" })).toBeTruthy();
  });

  it("signs in through the bridge", async () => {
    const bridge = installFakeBridge(null);
    window.location.hash = "#/projects";
    render(<App />);
    fireEvent.change(await screen.findByLabelText("Username"), { target: { value: "dit.sam" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Projects" })).toBeTruthy();
    expect(bridge.auth.login).toHaveBeenCalledWith("dit.sam", "secret");
  });

  it.each(ROUTES)("renders %s from the API", async (hash, heading, content) => {
    installFakeBridge();
    window.location.hash = hash;
    render(<App />);
    expect(await screen.findByRole("heading", { level: 1, name: heading })).toBeTruthy();
    expect((await screen.findAllByText(content)).length).toBeGreaterThan(0);
  });

  it("sends Idempotency-Key on creating POSTs", async () => {
    const bridge = installFakeBridge();
    const { create } = await import("./api/client");
    await create("/resolve-jobs", {}).catch(() => {});
    const req = (bridge.api.request as ReturnType<typeof import("vitest").vi.fn>).mock.calls[0][0];
    expect(req.idempotencyKey).toMatch(/[0-9a-f-]{36}/);
  });
});
