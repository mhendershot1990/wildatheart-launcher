import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { App } from "@/App";
import { installFakeBridge } from "@/test/fakeBridge";
import { workstation } from "@/test/fixtures";

afterEach(cleanup);

it("adds this Mac at sign-in, then saves its folders", async () => {
  const bridge = installFakeBridge();
  bridge.shell.chooseFolder = async () => "/Volumes/Lucid";
  window.location.hash = "#/settings";
  render(<App />);
  const cloud = await screen.findByRole("group", { name: "Cloud" });
  expect(bridge.thisMac.register).toHaveBeenCalledOnce();
  expect(within(cloud).getByText("Not set")).toBeTruthy();
  expect(await screen.findByText("Connected")).toBeTruthy();

  fireEvent.click(within(cloud).getByRole("button", { name: "Choose…" }));
  const sent = vi.mocked(bridge.api.request).mock.calls;
  await waitFor(() => {
    const changes = sent.map(([req]) => req).filter((req) => req.method !== "GET");
    expect(changes).toContainEqual({
      method: "PUT",
      path: "/workstation/mounts/cloud",
      body: { mount_path: "/Volumes/Lucid" },
    });
  });
});

it("says so when no folders are set", async () => {
  const bridge = installFakeBridge();
  const bare = { ...workstation, mounts: [] };
  bridge.thisMac.register = async () => ({ ok: true, status: 200, data: bare });
  window.location.hash = "#/";
  render(<App />);
  expect(await screen.findByText(/This Mac has no folders set/)).toBeTruthy();
});

it("keeps the server's settings out of the way without signing in", async () => {
  const bridge = installFakeBridge(null);
  window.location.hash = "#/settings";
  render(<App />);
  expect(await screen.findByText(/This Mac adds itself when you sign in/)).toBeTruthy();
  expect(await screen.findByLabelText("Server")).toBeTruthy();
  expect(bridge.thisMac.register).not.toHaveBeenCalled();
});
