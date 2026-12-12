import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "@/App";
import { installFakeBridge } from "@/test/fakeBridge";
import { resolveReady } from "@/test/fixtures/resolve";

afterEach(cleanup);

async function asAdmin() {
  const bridge = installFakeBridge();
  const info = await bridge.auth.current();
  bridge.auth.current = async () => info && { ...info, user: { ...info.user, role: "admin" } };
  return bridge;
}

describe("Settings → Resolve", () => {
  it("shows each check, and the title-bar dot opens it", async () => {
    await asAdmin();
    window.location.hash = "#/projects";
    render(<App />);
    fireEvent.click(await screen.findByRole("link", { name: "Resolve: Resolve 20.2.0 running" }));
    expect(await screen.findByLabelText("Resolve Studio installed: ok")).toBeTruthy();
    expect(screen.getByText("Version 20.2.0 (build 20.2.00013)")).toBeTruthy();
    expect(screen.getByLabelText("External scripting: ok")).toBeTruthy();
    expect(await screen.findByLabelText("Render node on the server: ok")).toBeTruthy();
    expect(screen.getByLabelText("Headless worker: ok")).toBeTruthy();
    // Server config, read-only.
    expect(await screen.findByText("WAH Proxy")).toBeTruthy();
    expect(screen.getByText("open_project → import → render")).toBeTruthy();
  });

  it("gives a fix for each failing check and re-checks on demand", async () => {
    const bridge = installFakeBridge();
    bridge.resolve.status = vi.fn(async () => ({
      ...resolveReady,
      running: false,
      workerRunning: false,
      scripting: { state: "off" as const, mode: 0, file: "/x/config.dat" },
    }));
    window.location.hash = "#/settings?tab=resolve";
    render(<App />);
    expect(await screen.findByLabelText("External scripting: failed")).toBeTruthy();
    expect(screen.getByText(/External scripting using: Local, then restart Resolve/)).toBeTruthy();
    expect(screen.getByLabelText("Resolve running: warn")).toBeTruthy();
    expect(screen.getByText(/-nogui/)).toBeTruthy();
    expect(screen.getByText(/uv run wah-resolve-worker/)).toBeTruthy();
    // Producers can't read workstations: unknown, not a guess.
    expect(screen.getByLabelText("Render node on the server: unknown")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Resolve: Resolve scripting is off" })).toBeTruthy();

    const calls = vi.mocked(bridge.resolve.status).mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Re-check" }));
    await waitFor(() => expect(vi.mocked(bridge.resolve.status).mock.calls.length).toBe(calls + 1));
  });
});

describe("clip detail", () => {
  it("shows rendered proxies from GET /clips/{uuid}, and why Open in Resolve is off", async () => {
    installFakeBridge();
    window.location.hash = "#/p/p-001/media";
    render(<App />);
    fireEvent.doubleClick(await screen.findByText("A002_C001_1201XQ"));
    expect(await screen.findByText("Proxy on LucidLink")).toBeTruthy();
    expect(screen.getByTitle("Linked as proxy in Resolve")).toBeTruthy();
    const open = screen.getByRole("button", { name: "Open in Resolve" }) as HTMLButtonElement;
    expect(open.disabled).toBe(true);
    expect(screen.getByText(/comes with the Resolve plugin/)).toBeTruthy();
  });
});
