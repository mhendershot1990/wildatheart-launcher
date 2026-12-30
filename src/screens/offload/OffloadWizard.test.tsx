import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "@/App";
import type { ApiRequest, LauncherBridge } from "../../../shared/bridge";
import { emitCopyd, engineReady, installFakeBridge } from "@/test/fakeBridge";
import { job, scanSummary } from "@/test/fixtures/offload";
import { session } from "@/test/fixtures/projects";
import {
  button,
  choose,
  click,
  goOn,
  openVolumes as open,
  previews,
  scan,
  toReview,
} from "./wizardTesting";

afterEach(cleanup);

/** Every preview also says the paths need the project field `program`. */
function needProgram(bridge: LauncherBridge) {
  const answer = bridge.api.request;
  bridge.api.request = vi.fn(async (req: ApiRequest) => {
    const result = await answer(req);
    if (!req.path.endsWith("/copy-plan/preview") || !result.ok) return result;
    const field = {
      name: "program",
      label: "Program",
      source: "project_field",
      path_templates: ["originals"],
      paths: [],
      field: "program",
      options: null,
    };
    return {
      ...result,
      data: { ...(result.data as object), missing_variables: [field], ready: false },
    };
  });
}

const registered = (bridge: LauncherBridge) =>
  vi.mocked(bridge.copyd.register).mock.calls.at(-1)![0];

describe("offload wizard: by hand", () => {
  it("can offload every drive, not only camera cards", async () => {
    open();
    expect(await screen.findAllByRole("button", { name: "Offload…" })).toHaveLength(3);
  });

  it("places the camera files, asks for the missing camera and copies without a workflow", async () => {
    const bridge = open();
    bridge.copyd.jobs = vi.fn(async () => [job({ bytesDone: 0 })]);
    await scan();
    expect(await screen.findByText(/Nothing to copy yet/)).toBeTruthy();
    await choose("Path for Original camera files", "originals");
    await choose("Missing Camera", "c-a");
    await goOn();
    expect(screen.getByRole("region", { name: "Placed by hand" })).toBeTruthy();
    expect(button("Continue").disabled).toBe(true);
    fireEvent.click(await screen.findByRole("checkbox", { name: /^Locations/ }));
    await goOn();
    expect(await screen.findByText("NAS/Footage/A/A003")).toBeTruthy();
    expect(screen.getByRole("note").textContent).toMatch(/2 files stay only on the source/);
    await goOn("Start copy");
    expect(await screen.findByText(/0 \/ 10 files/)).toBeTruthy();
    expect(registered(bridge)).toMatchObject({
      roll_name: "A003",
      camera_uuid: "c-a",
      reoffload: false,
      copy_rows: [{ match: { asset_type: "ocf" }, path_templates: ["originals"], keep: "all" }],
      jobs: [
        {
          workflow: null,
          destinations: [{ kind: "locations" }],
          verify_mode: "verified_with_source",
          extra_checksums: [],
        },
      ],
    });
    expect(bridge.copyd.start).toHaveBeenCalledWith("o-9");
    await vi.waitFor(() => {
      act(() => emitCopyd({ event: "progress", jobId: "job-9", bytesDone: 400, filesDone: 4 }));
      expect(screen.getByText(/4 \/ 10 files .* 40%/)).toBeTruthy();
    });
  });

  it("tags a folder and skips a file, and previews both", async () => {
    const bridge = open();
    await scan();
    fireEvent.click(await screen.findByRole("checkbox", { name: "Select Docs" }));
    await choose("Tag", "document");
    await choose("Tag path", "documents");
    click("Tag selection");
    expect(await screen.findByText("Documents · → Documents (NAS)")).toBeTruthy();
    click("Open Docs");
    fireEvent.click(screen.getByRole("checkbox", { name: "Select scan.pdf" }));
    click("Skip");
    await vi.waitFor(() =>
      expect(previews(bridge).at(-1)?.body).toMatchObject({
        tags: { Docs: { asset_type: "document", path_templates: ["documents"] } },
        exclude: ["Docs/scan.pdf"],
        jobs: [{ workflow: null, drive_paths: [] }],
      }),
    );
    expect(screen.getByText("Skipped")).toBeTruthy();
  });
});

describe("offload wizard: workflows", () => {
  it("settles a clash by hand and gives each workflow its own destinations", async () => {
    const bridge = open();
    await scan();
    fireEvent.click(await screen.findByRole("checkbox", { name: "Camera card" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Backup drive" }));
    await choose("Camera", "c-a");
    await choose("Workflow for these files", "wf-card");
    // The other workflow has nothing left to take, so it can't start.
    expect(await screen.findByText(/Backup drive takes none of these files/)).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox", { name: "Backup drive" }));
    await goOn();
    const block = within(await screen.findByRole("region", { name: "Camera card" }));
    expect(block.getByRole<HTMLInputElement>("checkbox", { name: /^Locations/ }).checked).toBe(
      true,
    );
    expect(screen.queryByRole("region", { name: "Placed by hand" })).toBeNull();
    await goOn();
    await goOn("Start copy");
    await vi.waitFor(() => expect(bridge.copyd.register).toHaveBeenCalled());
    expect(registered(bridge).jobs).toEqual([
      {
        workflow: "wf-card",
        destinations: [{ kind: "locations" }],
        verify_mode: "verified",
        extra_checksums: ["md5"],
        resolve: null,
      },
    ]);
  });

  it("sends a Full workflow on to Resolve, which needs a verified copy", async () => {
    const bridge = open();
    await scan();
    fireEvent.click(await screen.findByRole("checkbox", { name: "Card to proxies" }));
    await choose("Camera", "c-a");
    await goOn();
    await choose("Run on", "any_render_node");
    await choose(/^Verification/, "none");
    expect(await screen.findByText(/pick Locations and a verification/)).toBeTruthy();
    await choose(/^Verification/, "verified");
    await goOn();
    await goOn("Start copy");
    await vi.waitFor(() => expect(bridge.copyd.register).toHaveBeenCalled());
    expect(registered(bridge).jobs[0].resolve).toEqual({
      target: { kind: "any_render_node" },
      resolve_project: null,
      audio_sources: null,
      primary_recorder: null,
    });
  });
});

describe("offload wizard: several places", () => {
  it("stops at a location that isn't mounted, and gives a drive its own path", async () => {
    const bridge = open();
    await scan();
    await choose("Camera", "c-a");
    await choose("Path for Original camera files", "originals");
    const second = await screen.findByRole("combobox", { name: /camera files \(2\)/ });
    // One path per location: the NAS is taken.
    expect(within(second).queryByRole("option", { name: "Documents (NAS)" })).toBeNull();
    fireEvent.change(second, { target: { value: "stock" } });
    await goOn();
    fireEvent.click(await screen.findByRole("checkbox", { name: /^Locations/ }));
    expect(await screen.findByText(/no folder for Cloud/)).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox", { name: /^Locations/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /^SHUTTLE_07/ }));
    await choose("Path on SHUTTLE_07", "documents");
    await vi.waitFor(() =>
      expect(previews(bridge).at(-1)?.body).toMatchObject({
        copy_rows: [{ path_templates: ["originals", "stock"] }],
        jobs: [{ workflow: null, drive_paths: ["documents"] }],
      }),
    );
    await goOn();
    await goOn("Start copy");
    await vi.waitFor(() => expect(bridge.copyd.register).toHaveBeenCalled());
    expect(registered(bridge).jobs[0].destinations).toEqual([
      {
        kind: "shuttle",
        label: "SHUTTLE_07",
        volume_path: "/Volumes/SHUTTLE_07",
        path_template: "documents",
      },
    ]);
  });

  it("lets both workflows take the same files", async () => {
    const bridge = open();
    await scan();
    fireEvent.click(await screen.findByRole("checkbox", { name: "Camera card" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Backup drive" }));
    fireEvent.change(await screen.findByRole("combobox", { name: "Workflow for these files" }), {
      target: { value: "all" },
    });
    await vi.waitFor(() => {
      const { tags } = previews(bridge).at(-1)?.body as { tags: Record<string, object> };
      const taken = Object.values(tags);
      expect(taken).toHaveLength(8);
      expect(taken[0]).toEqual({ workflows: ["wf-card", "wf-backup"] });
    });
  });
});

describe("offload wizard: project fields", () => {
  it("tells a non-producer that a producer must fill it in", async () => {
    open((bridge) => {
      needProgram(bridge);
      bridge.auth.current = async () => ({
        ...session,
        user: { ...session.user, role: "assistant" },
      });
    });
    await scan();
    expect(await screen.findByText(/Only a producer or admin can fill it in/)).toBeTruthy();
  });

  it("lets a producer save it to the project", async () => {
    const bridge = open(needProgram);
    await scan();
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
  it("shows why the server refused the plan and stays on the step", async () => {
    const bridge = open();
    bridge.copyd.register = vi.fn(async () => {
      throw new Error("Error invoking remote method 'copyd:register': Error: Still needed: Day.");
    });
    await toReview();
    await goOn("Start copy");
    expect(await screen.findByText("Still needed: Day.")).toBeTruthy();
    expect(button("Start copy")).toBeTruthy();
    expect(bridge.copyd.start).not.toHaveBeenCalled();
  });

  it("closing the wizard discards the scan and anything registered for it", async () => {
    const bridge = open();
    await toReview();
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
    await scan();
    expect(await screen.findByText(/too many files to check right away/)).toBeTruthy();
    await goOn();
    fireEvent.click(await screen.findByRole("checkbox", { name: /^Locations/ }));
    expect(previews(bridge)).toHaveLength(0);
    click("Register files");
    // Now the plan is known, the camera files can still be placed here.
    await choose("Path for Original camera files", "originals");
    await choose("Missing Camera", "c-a");
    expect(await screen.findByText(/8 to copy/)).toBeTruthy();
    expect(previews(bridge).at(-1)?.body).toMatchObject({ offload: "o-staged" });
    expect(previews(bridge).at(-1)?.body).not.toHaveProperty("lines");
    await goOn("Start copy");
    await vi.waitFor(() => expect(bridge.copyd.register).toHaveBeenCalled());
    expect(bridge.copyd.stage).toHaveBeenCalledTimes(1);
  });
});

describe("offload wizard: engine", () => {
  it("explains a copy engine that isn't running", async () => {
    const bridge = installFakeBridge();
    bridge.copyd.status = vi.fn(async () => ({
      ...engineReady,
      helper: "unavailable" as const,
      error: "wah-copyd not found (looked in /x)",
    }));
    window.location.hash = "#/p/p-001/volumes";
    render(<App />);
    expect(await screen.findByText(/copy engine isn't running/)).toBeTruthy();
    expect(screen.getByText("wah-copyd not found (looked in /x)")).toBeTruthy();
  });
});
