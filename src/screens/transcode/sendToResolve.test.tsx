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

const choose = (m: ReturnType<typeof modal>, name: string | RegExp, value: string) =>
  fireEvent.change(m.getByRole("combobox", { name }), { target: { value } });

const posted = (bridge: ReturnType<typeof installFakeBridge>, path: string) =>
  vi
    .mocked(bridge.api.request)
    .mock.calls.map((c) => c[0] as ApiRequest)
    .find((r) => r.method === "POST" && r.path === path);

async function openJobs() {
  window.location.hash = "#/p/p-001/jobs";
  render(<App />);
  fireEvent.click(await screen.findByRole("button", { name: "Send to Resolve" }));
  return modal();
}

describe("Transcode jobs", () => {
  it("lists the server's Resolve jobs with workflow, step, items and target", async () => {
    installFakeBridge();
    window.location.hash = "#/p/p-001/jobs";
    render(<App />);
    expect(await screen.findByText("render (3/3)")).toBeTruthy();
    expect(screen.getAllByText("Proxies").length).toBeGreaterThan(0);
    expect(screen.getByText("2/6 done")).toBeTruthy();
    expect(screen.getAllByText("This workstation")).toHaveLength(4);
    // Producers may cancel any job that hasn't finished.
    expect(screen.getAllByRole("button", { name: "Cancel" })).toHaveLength(3);
    expect(screen.getByText("By hand")).toBeTruthy();
    expect(await screen.findByText("Card to proxies")).toBeTruthy();
    expect(screen.getByText(/Only admins can list workstations/)).toBeTruthy();
  });

  it("moves a queued job in front of the one before it", async () => {
    const bridge = installFakeBridge();
    window.location.hash = "#/p/p-001/jobs";
    render(<App />);
    const up = await screen.findAllByRole("button", { name: "Run earlier" });
    expect(up).toHaveLength(2); // the running job stays where it is
    fireEvent.click(up[1]);
    await waitFor(() =>
      expect(posted(bridge, "/resolve-jobs/rj-3/move")?.body).toEqual({ before: "rj-1" }),
    );
  });
});

describe("Send to Resolve", () => {
  it("sends whole rolls to this workstation with POST /resolve-jobs", async () => {
    const bridge = installFakeBridge();
    const m = await openJobs();
    await m.findByRole("option", { name: "Proxies" });
    choose(m, /^Run(?! on)/, "wf-proxies");
    fireEvent.click(await m.findByRole("checkbox", { name: "A001" }));
    fireEvent.click(m.getByRole("button", { name: "Send 1 rolls" }));
    await waitFor(() => {
      const sent = posted(bridge, "/resolve-jobs");
      expect(sent?.body).toEqual({
        project: "p-001",
        workflow: "wf-proxies",
        clips: [],
        rolls: ["r-a001"],
        target: { kind: "workstation" },
        resolve_project: null,
        audio_sources: null,
        primary_recorder: null,
      });
      expect(sent?.idempotencyKey).toBeTruthy();
    });
    expect(await screen.findByText("Sent to Resolve")).toBeTruthy();
  });

  it("renders by hand, without a workflow", async () => {
    const bridge = installFakeBridge();
    const m = await openJobs();
    choose(m, /^Run(?! on)/, "render");
    expect(m.getByText("Choose the render's preset, path and tag.")).toBeTruthy();
    await m.findByRole("option", { name: "Proxy on LucidLink" });
    choose(m, "Render preset", "proxy_lucidlink");
    choose(m, "Path", "proxies");
    choose(m, "Tag of the result", "proxy");
    fireEvent.click(await m.findByRole("checkbox", { name: "A001" }));
    fireEvent.click(m.getByRole("button", { name: "Send 1 rolls" }));
    await waitFor(() =>
      expect(posted(bridge, "/resolve-jobs")?.body).toMatchObject({
        workflow: null,
        steps: [
          {
            type: "render",
            preset: "proxy_lucidlink",
            path_template: "proxies",
            asset_type: "proxy",
            link_as_proxy: false,
          },
        ],
      }),
    );
  });
});

describe("Send to Resolve: what can't be sent", () => {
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

  it("asks for the primary recorder when a syncing workflow uses one", async () => {
    installFakeBridge();
    const m = await openJobs();
    await m.findByRole("option", { name: "Shoot day" });
    choose(m, /^Run(?! on)/, "wf-day");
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
