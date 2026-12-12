import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "@/App";
import type { ApiRequest } from "../../../shared/bridge";
import { emitCopyd, installFakeBridge } from "@/test/fakeBridge";
import { job, scanSummary } from "@/test/fixtures/offload";
import { session } from "@/test/fixtures/projects";

afterEach(cleanup);

function open(setup?: (bridge: ReturnType<typeof installFakeBridge>) => void) {
  const bridge = installFakeBridge();
  setup?.(bridge);
  window.location.hash = "#/p/p-001/volumes";
  render(<App />);
  return bridge;
}

/** Every preview also says the rules need the project field `program`. */
function needProgram(bridge: ReturnType<typeof installFakeBridge>) {
  const answer = bridge.api.request;
  bridge.api.request = vi.fn(async (req: ApiRequest) => {
    const result = await answer(req);
    if (!req.path.endsWith("/copy-rules/preview") || !result.ok) return result;
    const field = {
      name: "program",
      label: "Program",
      source: "project_field",
      profiles: ["ocf"],
      field: "program",
      options: null,
    };
    const data = result.data as { missing_variables: unknown[] };
    const missing = [...data.missing_variables, field];
    return { ...result, data: { ...data, missing_variables: missing, ready: false } };
  });
}

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>("button", { name });
const previews = (bridge: ReturnType<typeof open>) =>
  vi
    .mocked(bridge.api.request)
    .mock.calls.map(([r]) => r)
    .filter((r) => r.path === "/projects/p-001/copy-rules/preview");

async function openWizard(mode: "As-is" | "Camera card") {
  fireEvent.click(await screen.findByRole("button", { name: "Offload…" }));
  expect(await screen.findByRole("heading", { name: "Offload A003" })).toBeTruthy();
  fireEvent.click(await screen.findByRole("radio", { name: new RegExp(mode) }));
}

describe("offload wizard: mode", () => {
  it("asks for the mode first, explaining each, and scans only after it", async () => {
    const bridge = open();
    fireEvent.click(await screen.findByRole("button", { name: "Offload…" }));
    expect(await screen.findByText(/Keeps the source's own folder structure/)).toBeTruthy();
    expect(screen.getByText(/Sorts the files into the project's folders/)).toBeTruthy();
    expect(screen.queryByText("Roll name")).toBeNull();
    expect(bridge.copyd.scan).not.toHaveBeenCalled();
  });

  it("copies as-is: no camera or day questions, a folder under the project, then copy", async () => {
    const bridge = open();
    bridge.copyd.jobs = vi.fn(async () => [job({ bytesDone: 0 })]);
    await openWizard("As-is");
    fireEvent.change(screen.getByPlaceholderText("(the project folder itself)"), {
      target: { value: "Graded/" },
    });
    click("Scan");
    // Straight to the review: the plan lands under the chosen folder, system files aren't copied.
    expect(await screen.findByText("Graded")).toBeTruthy();
    expect(screen.queryByText("Camera")).toBeNull();
    expect(previews(bridge).at(-1)?.body).toMatchObject({
      layout: "as_is",
      as_is_folder: "Graded",
    });
    expect(await screen.findByText(/8 to copy · 0 indexed in place · 2 not copied/)).toBeTruthy();
    click("Continue");
    fireEvent.click(await screen.findByRole("checkbox", { name: /^NAS/ }));
    click("Start copy");
    expect(await screen.findByText(/0 \/ 10 files/)).toBeTruthy();
    const reg = vi.mocked(bridge.copyd.register).mock.calls[0];
    expect(reg[1]).toBe("scan-1");
    expect(reg[0]).toMatchObject({ layout: "as_is", as_is_folder: "Graded", exclude: [] });
    expect(reg[0]).not.toHaveProperty("roll_name");
    expect(bridge.copyd.start).toHaveBeenCalledWith("o-9");
    expect(screen.getByText(/Registered as roll/)).toBeTruthy();
    await vi.waitFor(() => {
      act(() => emitCopyd({ event: "progress", jobId: "job-9", bytesDone: 400, filesDone: 4 }));
      expect(screen.getByText(/4 \/ 10 files .* 40%/)).toBeTruthy();
    });
  });
});

describe("offload wizard: camera card", () => {
  it("asks for exactly the missing camera, keeping Continue off until the plan is ready", async () => {
    const bridge = open();
    await openWizard("Camera card");
    click("Scan");
    expect(await screen.findByText("Still needed: Camera.")).toBeTruthy();
    expect(screen.getByDisplayValue("A003")).toBeTruthy(); // roll name from the card
    expect(screen.queryByText("Shoot day")).toBeNull();
    expect(button("Continue").disabled).toBe(true);
    fireEvent.change(screen.getByRole("combobox", { name: "Camera" }), {
      target: { value: "c-a" },
    });
    expect(await screen.findByText(/Everything the project's folder rules need/)).toBeTruthy();
    expect(button("Continue").disabled).toBe(false);
    click("Continue");
    expect(await screen.findByText("Footage/D01/A/A003")).toBeTruthy();
    click("Continue");
    fireEvent.click(await screen.findByRole("checkbox", { name: /^NAS/ }));
    click("Start copy");
    await vi.waitFor(() => expect(bridge.copyd.start).toHaveBeenCalled());
    expect(vi.mocked(bridge.copyd.register).mock.calls[0][0]).toMatchObject({
      layout: "rules",
      roll_name: "A003",
      camera_uuid: "c-a",
      reoffload: false,
    });
  });

  it("re-previews when a clip is deselected and registers it as excluded", async () => {
    const bridge = open();
    await openWizard("As-is");
    click("Scan");
    expect(await screen.findByText(/8 to copy/)).toBeTruthy();
    fireEvent.click(screen.getByText("A003/A003_C002_1201XQ.RDC/A003_C002_1201XQ"));
    expect(await screen.findByText(/6 to copy · 0 indexed in place · 4 not copied/)).toBeTruthy();
    expect(previews(bridge).at(-1)?.body).toMatchObject({
      exclude: ["A003/A003_C002_1201XQ.RDC"],
    });
    click("Continue");
    fireEvent.click(await screen.findByRole("checkbox", { name: /^NAS/ }));
    click("Start copy");
    await vi.waitFor(() => expect(bridge.copyd.register).toHaveBeenCalled());
    expect(vi.mocked(bridge.copyd.register).mock.calls[0][0].exclude).toEqual([
      "A003/A003_C002_1201XQ.RDC",
    ]);
  });

  it("tells a non-producer that a producer must fill in a project field", async () => {
    open((bridge) => {
      needProgram(bridge);
      bridge.auth.current = async () => ({
        ...session,
        user: { ...session.user, role: "assistant" },
      });
    });
    await openWizard("Camera card");
    click("Scan");
    expect(await screen.findByText(/Only a producer or admin can fill it in/)).toBeTruthy();
    expect(button("Continue").disabled).toBe(true);
  });

  it("lets a producer save a missing project field to the project", async () => {
    const bridge = open(needProgram);
    await openWizard("Camera card");
    click("Scan");
    fireEvent.change(await screen.findByRole("textbox", { name: "Program" }), {
      target: { value: "Nature" },
    });
    click("Save to project");
    await vi.waitFor(() =>
      expect(bridge.api.request).toHaveBeenCalledWith(
        expect.objectContaining({
          method: "PATCH",
          path: "/projects/p-001",
          body: { fields: { program: "Nature" } },
        }),
      ),
    );
  });
});

describe("offload wizard: registering", () => {
  async function toDestinations(bridge: ReturnType<typeof open>) {
    await openWizard("As-is");
    click("Scan");
    await screen.findByText(/8 to copy/);
    click("Continue");
    fireEvent.click(await screen.findByRole("checkbox", { name: /^NAS/ }));
    return bridge;
  }

  it("shows why the server refused the plan and stays on the step", async () => {
    const bridge = open();
    bridge.copyd.register = vi.fn(async () => {
      throw new Error(
        "Error invoking remote method 'copyd:register': Error: The project's folder rules still need: Camera.",
      );
    });
    await toDestinations(bridge);
    click("Start copy");
    expect(await screen.findByText("The project's folder rules still need: Camera.")).toBeTruthy();
    expect(button("Start copy")).toBeTruthy();
    expect(bridge.copyd.start).not.toHaveBeenCalled();
  });

  it("closing the wizard discards the scan and anything registered for it", async () => {
    const bridge = open();
    await toDestinations(bridge);
    click("Close");
    await vi.waitFor(() => expect(bridge.copyd.discard).toHaveBeenCalledWith("scan-1"));
    expect(bridge.copyd.register).not.toHaveBeenCalled();
  });

  it("registers a big source's files after its destinations, then previews it by offload", async () => {
    const bridge = open();
    bridge.copyd.scan = vi.fn(async () => ({
      ...scanSummary,
      fileCount: 30_000,
      scanId: "scan-1",
    }));
    await openWizard("As-is");
    click("Scan");
    fireEvent.click(await screen.findByRole("checkbox", { name: /^NAS/ }));
    expect(previews(bridge)).toHaveLength(0);
    click("Register files");
    expect(await screen.findByText(/8 to copy/)).toBeTruthy();
    expect(bridge.copyd.stage).toHaveBeenCalledWith(
      expect.objectContaining({ layout: "as_is", destinations: [{ label: "NAS", kind: "nas" }] }),
      "scan-1",
    );
    expect(previews(bridge).at(-1)?.body).toMatchObject({ offload: "o-staged" });
    expect(previews(bridge).at(-1)?.body).not.toHaveProperty("lines");
    click("Back");
    await vi.waitFor(() => expect(bridge.copyd.discard).toHaveBeenCalledWith("scan-1", true));
  });
});

describe("offload wizard: engine", () => {
  it("explains a copy engine that isn't running", async () => {
    const bridge = installFakeBridge();
    bridge.copyd.status = vi.fn(async () => ({
      ...(await import("@/test/fakeBridge")).engineReady,
      helper: "unavailable" as const,
      error: "wah-copyd not found (looked in /x)",
    }));
    window.location.hash = "#/p/p-001/volumes";
    render(<App />);
    expect(await screen.findByText(/copy engine isn't running/)).toBeTruthy();
    expect(screen.getByText("wah-copyd not found (looked in /x)")).toBeTruthy();
  });
});
