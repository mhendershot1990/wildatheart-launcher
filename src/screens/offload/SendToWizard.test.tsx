import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "@/App";
import { installFakeBridge } from "@/test/fakeBridge";

afterEach(cleanup);

const CLIP1 = "A003/A003_C001_1201XQ.RDC/A003_C001_1201XQ";
const FIRST_FILE = "A003/A003_C001_1201XQ.RDC/A003_C001_1201XQ_001.R3D";

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>("button", { name });

function previews(bridge: ReturnType<typeof installFakeBridge>) {
  return vi
    .mocked(bridge.api.request)
    .mock.calls.map(([r]) => r)
    .filter((r) => r.path === "/projects/p-001/copy-rules/preview");
}

async function toReview(mode: "As-is" | "Camera card") {
  const bridge = installFakeBridge();
  window.location.hash = "#/p/p-001/volumes";
  render(<App />);
  fireEvent.click(await screen.findByRole("button", { name: "Offload…" }));
  fireEvent.click(await screen.findByRole("radio", { name: new RegExp(mode) }));
  click("Scan");
  if (mode === "Camera card") {
    fireEvent.change(await screen.findByRole("combobox", { name: "Camera" }), {
      target: { value: "c-a" },
    });
    await screen.findByText(/Everything the project's folder rules need/);
    click("Continue");
  }
  await screen.findByText(/Deselected files are registered/);
  return bridge;
}

const sendTo = () => screen.getByRole<HTMLSelectElement>("combobox", { name: `Send ${CLIP1} to` });

describe("offload wizard: Send to…", () => {
  it("a choice re-runs the preview with the override and shows the resulting folder", async () => {
    const bridge = await toReview("Camera card");
    fireEvent.change(sendTo(), { target: { value: "proxy" } });
    expect(await screen.findByText("overridden")).toBeTruthy();
    expect(await screen.findAllByText("02_PROXIES/A003")).toBeTruthy();
    expect(previews(bridge).at(-1)?.body).toMatchObject({
      profile_overrides: { [FIRST_FILE]: "proxy" },
    });
  });

  it("reset goes back to the rules and sends no override", async () => {
    const bridge = await toReview("Camera card");
    fireEvent.change(sendTo(), { target: { value: "proxy" } });
    await screen.findByText("overridden");
    click(/Reset .* to the project's rules/);
    await vi.waitFor(() =>
      expect(previews(bridge).at(-1)?.body).toMatchObject({ profile_overrides: {} }),
    );
    expect(screen.queryByText("overridden")).toBeNull();
  });

  it("is hidden in the as-is layout, which sends no overrides", async () => {
    const bridge = await toReview("As-is");
    expect(screen.queryByRole("combobox", { name: /^Send / })).toBeNull();
    expect(previews(bridge).at(-1)?.body).not.toHaveProperty("profile_overrides");
  });

  it("a profile that needs a missing value blocks Continue until it is reset", async () => {
    await toReview("Camera card");
    expect(button("Continue").disabled).toBe(false);
    fireEvent.change(sendTo(), { target: { value: "graded" } });
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByText(/Still needed: Shoot day \/ session/)).toBeTruthy();
    expect(button("Continue").disabled).toBe(true);
    click(/Reset .* to the project's rules/);
    await vi.waitFor(() => expect(button("Continue").disabled).toBe(false));
  });

  it("registers with the choices", async () => {
    const bridge = await toReview("Camera card");
    fireEvent.change(sendTo(), { target: { value: "proxy" } });
    await screen.findByText("overridden");
    click("Continue");
    fireEvent.click(await screen.findByRole("checkbox", { name: /^NAS/ }));
    click("Start copy");
    await vi.waitFor(() => expect(bridge.copyd.register).toHaveBeenCalled());
    expect(vi.mocked(bridge.copyd.register).mock.calls[0][0]).toMatchObject({
      layout: "rules",
      profile_overrides: { [FIRST_FILE]: "proxy" },
    });
  });
});
