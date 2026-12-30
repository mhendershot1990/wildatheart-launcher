import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { App } from "@/App";
import { installFakeBridge } from "@/test/fakeBridge";
import { workstations } from "@/test/fixtures/resolve";

afterEach(cleanup);

it("adds this Mac at sign-in, then saves its folders and Resolve switch", async () => {
  const bridge = installFakeBridge();
  bridge.shell.chooseFolder = async () => "/Volumes/Lucid";
  window.location.hash = "#/settings";
  render(<App />);
  const cloud = await screen.findByRole("group", { name: "Cloud" });
  expect(bridge.thisMac.register).toHaveBeenCalledOnce();
  expect(within(cloud).getByText("Not set")).toBeTruthy();
  expect(await screen.findByText("Connected")).toBeTruthy();

  fireEvent.click(within(cloud).getByRole("button", { name: "Choose…" }));
  fireEvent.click(screen.getByRole("button", { name: "Can run Resolve jobs" }));
  const sent = vi.mocked(bridge.api.request).mock.calls;
  await waitFor(() => {
    const changes = sent.map(([req]) => req).filter((req) => req.method !== "GET");
    expect(changes).toContainEqual({
      method: "PUT",
      path: "/workstation/mounts/cloud",
      body: { mount_path: "/Volumes/Lucid" },
    });
    expect(changes).toContainEqual({
      method: "PATCH",
      path: "/workstation",
      body: { is_render_node: false },
    });
  });
});

it("says so when no folders are set", async () => {
  const bridge = installFakeBridge();
  const bare = { ...workstations[0], mounts: [] };
  bridge.thisMac.register = async () => ({ ok: true, status: 200, data: bare });
  window.location.hash = "#/projects";
  render(<App />);
  expect(await screen.findByText(/This Mac has no folders set/)).toBeTruthy();
});
