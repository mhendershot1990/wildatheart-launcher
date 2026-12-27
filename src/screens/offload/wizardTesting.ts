import { createElement } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { vi } from "vitest";
import { App } from "@/App";
import type { LauncherBridge } from "../../../shared/bridge";
import { installFakeBridge } from "@/test/fakeBridge";

// Steps shared by the offload wizard tests. Not imported by app code.

export function openVolumes(setup?: (bridge: LauncherBridge) => void): LauncherBridge {
  const bridge = installFakeBridge();
  setup?.(bridge);
  window.location.hash = "#/p/p-001/volumes";
  render(createElement(App));
  return bridge;
}

export const button = (name: string | RegExp) =>
  screen.getByRole<HTMLButtonElement>("button", { name });
export const click = (name: string | RegExp) => fireEvent.click(button(name));
export const choose = async (name: string | RegExp, value: string) =>
  fireEvent.change(await screen.findByRole("combobox", { name }), { target: { value } });

/** Waits until the plan is checked and the step can be left. */
export async function goOn(name = "Continue") {
  await vi.waitFor(() => {
    if (button(name).disabled) throw new Error("still blocked");
  });
  click(name);
}

/** The first drive listed is the card A003. */
export async function scan() {
  fireEvent.click((await screen.findAllByRole("button", { name: "Offload…" }))[0]);
  click("Scan");
}

/** Camera files placed by hand, on the locations, up to the review. */
export async function toReview() {
  await scan();
  await choose("Path for Original camera files", "originals");
  await choose("Camera", "c-a");
  await goOn();
  fireEvent.click(await screen.findByRole("checkbox", { name: /^Locations/ }));
  await goOn();
  await screen.findByText(/8 to copy/);
}

export const previews = (bridge: LauncherBridge) =>
  vi
    .mocked(bridge.api.request)
    .mock.calls.map(([r]) => r)
    .filter((r) => r.path === "/projects/p-001/copy-plan/preview");
