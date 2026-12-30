import { describe, expect, it } from "vitest";
import { mounts, offloads, volumes } from "@/test/fixtures/offload";
import { workflows } from "@/test/fixtures/preview";
import { projects } from "@/test/fixtures/projects";
import { destinationChoices } from "./destinations";
import {
  buildRegistration,
  defaultRollName,
  HAND,
  initialForm,
  jobKeys,
  planValues,
  rollProblem,
  settingsFor,
  sourceFromFolder,
  sourceFromOffload,
  type WizardForm,
} from "./registration";

const project = projects[0];
const source = { name: "A003", path: "/Volumes/A003", format: "red" };
const form = (f: Partial<WizardForm> = {}): WizardForm => ({ ...initialForm(source), ...f });
const choicesWith = (over: Partial<Parameters<typeof destinationChoices>[0]> = {}) =>
  destinationChoices({ source, mounts, volumes, folders: [], ...over });
const choices = choicesWith();

describe("destinationChoices", () => {
  it("offers the locations, shuttles and folders", () => {
    const all = choicesWith({ folders: ["/Users/me/backup/"] });
    expect(all.map((c) => [c.label, c.kind, c.volumePath])).toEqual([
      ["Locations", "locations", undefined],
      ["SHUTTLE_07", "shuttle", "/Volumes/SHUTTLE_07"],
      ["backup", "shuttle", "/Users/me/backup"],
    ]);
  });

  it("never offers the source or a mounted location as a shuttle", () => {
    const asShuttle = volumes.map((v) => ({ ...v, kind: "shuttle" as const }));
    const all = choicesWith({ volumes: asShuttle });
    expect(all.map((c) => c.key)).toEqual(["locations", "/Volumes/SHUTTLE_07"]);
  });

  it("keeps labels unique", () => {
    const all = choicesWith({
      mounts: undefined,
      volumes: [],
      folders: ["/a/backup", "/b/backup"],
    });
    expect(all.map((c) => c.label)).toEqual(["backup", "backup 2"]);
  });
});

describe("copy jobs", () => {
  it("makes one per workflow, and one by hand only when files are placed by hand", () => {
    const row = { match: { asset_type: "ocf" }, path_templates: ["originals"] };
    expect(jobKeys(form(), undefined)).toEqual([HAND]);
    expect(jobKeys(form({ workflows: ["wf-card"] }), undefined)).toEqual(["wf-card"]);
    expect(jobKeys(form({ workflows: ["wf-card"], copyRows: [row] }), undefined)).toEqual([
      "wf-card",
      HAND,
    ]);
  });

  it("starts from the workflow's choices, else the locations, verified with source", () => {
    expect(settingsFor(form(), "wf-card", workflows, choices)).toEqual({
      destinations: ["locations"],
      drivePaths: {},
      verify: "verified",
      checksums: ["md5"],
      resolve: null,
    });
    expect(settingsFor(form(), HAND, workflows, choices)).toEqual({
      destinations: ["locations"],
      drivePaths: {},
      verify: "verified_with_source",
      checksums: [],
      resolve: null,
    });
  });
});

describe("buildRegistration", () => {
  it("builds the POST /offloads body with each job's own destinations", () => {
    const tags = { Docs: { asset_type: "document" } };
    const shuttle = "/Volumes/SHUTTLE_07";
    const settings = { destinations: [shuttle], drivePaths: { [shuttle]: "stock" }, checksums: [] };
    const card = { destinations: ["locations"], drivePaths: {}, checksums: ["md5" as const] };
    const reg = buildRegistration({
      project,
      source,
      form: form({ roll: " A003 ", camera: "c-a", tags }),
      choices,
      workflows,
      jobs: [
        { key: "wf-card", settings: { ...card, verify: "none", resolve: null } },
        { key: HAND, settings: { ...settings, verify: "verified", resolve: null } },
      ],
      reoffload: false,
      exclude: ["A003/clip1"],
    });
    expect(reg).toEqual({
      project: project.uuid,
      source_root: "/Volumes/A003",
      volume_name: "A003",
      roll_name: "A003",
      camera_uuid: "c-a",
      reoffload: false,
      tags,
      copy_rows: [],
      exclude: ["A003/clip1"],
      jobs: [
        {
          workflow: "wf-card",
          destinations: [{ kind: "locations" }],
          verify_mode: "none",
          extra_checksums: ["md5"],
          resolve: null,
        },
        {
          workflow: null,
          destinations: [
            { kind: "shuttle", label: "SHUTTLE_07", volume_path: shuttle, path_template: "stock" },
          ],
          verify_mode: "verified",
          extra_checksums: [],
          resolve: null,
        },
      ],
    });
  });

  it("previews with the same values, leaving out an invalid roll name", () => {
    const values = planValues(form({ roll: "-bad", day: "sd-1" }), [], source);
    expect(values).toMatchObject({ roll_name: undefined, shoot_day_uuid: "sd-1" });
  });

  it("keeps an offload's earlier skips when copying the rest of it", () => {
    const rest = sourceFromOffload({ ...offloads[3], exclude: ["old"] });
    const values = planValues(initialForm(rest), ["new"], rest);
    expect(values.exclude).toEqual(["old", "new"]);
    expect(values).not.toHaveProperty("roll_name");
  });
});

describe("roll names", () => {
  it("must be valid on the server, and are guessed from a folder", () => {
    expect(rollProblem(form({ roll: "-bad" }))).toMatch(/Roll names/);
    const folder = sourceFromFolder("/Users/me/test_footage/exr/C003C001_250110_R25P/");
    expect(folder.path).toBe("/Users/me/test_footage/exr/C003C001_250110_R25P");
    expect(defaultRollName(folder)).toBe("C003C001_250110_R25P");
    expect(defaultRollName({ name: "My Card (2)", path: "/x" })).toBe("My_Card_2_");
  });
});
