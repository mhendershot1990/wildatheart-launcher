import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ApiRequest } from "../../../shared/bridge";
import { App } from "@/App";
import { installFakeBridge } from "@/test/fakeBridge";
import { resolveReady } from "@/test/fixtures/resolve";

afterEach(cleanup);

function modal() {
  return within(
    screen.getByRole("heading", { name: "Send to Resolve" }).closest(".fixed") as HTMLElement,
  );
}

async function openJobs() {
  window.location.hash = "#/p/p-001/jobs";
  render(<App />);
  fireEvent.click(await screen.findByRole("button", { name: "Send to Resolve" }));
  return modal();
}

describe("Transcode jobs", () => {
  it("lists the server's Resolve jobs with recipe, step, items and target", async () => {
    installFakeBridge();
    window.location.hash = "#/p/p-001/jobs";
    render(<App />);
    expect(await screen.findByText("render (3/3)")).toBeTruthy();
    expect(screen.getAllByText("Proxies").length).toBeGreaterThan(0);
    expect(screen.getByText("2/6 done")).toBeTruthy();
    expect(screen.getAllByText("This workstation")).toHaveLength(2);
    // Producers may cancel any job that hasn't finished.
    expect(screen.getAllByRole("button", { name: "Cancel" })).toHaveLength(2);
    expect(screen.getByText(/Only admins can list workstations/)).toBeTruthy();
  });

  it("sends whole rolls to this workstation with POST /resolve-jobs", async () => {
    const bridge = installFakeBridge();
    const m = await openJobs();
    fireEvent.change(m.getByRole("combobox", { name: /^Recipe/ }), {
      target: { value: "proxies" },
    });
    fireEvent.click(await m.findByRole("checkbox", { name: "A001" }));
    fireEvent.click(m.getByRole("button", { name: "Send 1 rolls" }));
    await waitFor(() => {
      const posts = vi.mocked(bridge.api.request).mock.calls.map((c) => c[0] as ApiRequest);
      const sent = posts.find((r) => r.method === "POST" && r.path === "/resolve-jobs");
      expect(sent?.body).toEqual({
        project: "p-001",
        recipe: "proxies",
        clips: [],
        rolls: ["r-a001"],
        target: { kind: "workstation" },
        resolve_project: null,
        audio_sources: null,
        primary_recorder: null,
        priority: 0,
      });
      expect(sent?.idempotencyKey).toBeTruthy();
    });
    expect(await screen.findByText("Sent to Resolve")).toBeTruthy();
  });

  it("disables this workstation, with the reason, when Resolve isn't installed", async () => {
    const bridge = installFakeBridge();
    bridge.resolve.status = vi.fn(async () => ({ ...resolveReady, installed: false }));
    const m = await openJobs();
    const here = await m.findByRole("option", { name: /This workstation.*unavailable/ });
    expect((here as HTMLOptionElement).disabled).toBe(true);
    // Any render node is still allowed; the plugin target never is.
    const select = m.getByRole("combobox", { name: /^Run on/ }) as HTMLSelectElement;
    expect(select.value).toBe("any_render_node");
    const plugin = m.getByRole("option", { name: /My open Resolve.*unavailable/ });
    expect((plugin as HTMLOptionElement).disabled).toBe(true);
  });

  it("asks for the primary recorder when a syncing recipe uses one", async () => {
    installFakeBridge();
    const m = await openJobs();
    fireEvent.change(m.getByRole("combobox", { name: "Sync audio from" }), {
      target: { value: "primary" },
    });
    fireEvent.click(await m.findByRole("checkbox", { name: "A001" }));
    expect(m.getByText("Name the primary recorder.")).toBeTruthy();
    expect((m.getByRole("button", { name: "Send 1 rolls" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it("keeps Send to Resolve disabled for viewers, saying why", async () => {
    const bridge = installFakeBridge();
    const info = await bridge.auth.current();
    bridge.auth.current = async () => info && { ...info, user: { ...info.user, role: "viewer" } };
    window.location.hash = "#/p/p-001/jobs";
    render(<App />);
    const button = await screen.findByRole("button", { name: "Send to Resolve" });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("Viewers can't send jobs to Resolve.")).toBeTruthy();
  });
});
