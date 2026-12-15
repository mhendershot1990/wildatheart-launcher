import { describe, expect, it } from "vitest";
import { applyCopydEvent } from "@/api/copyd";
import { job, mounts, volumes } from "@/test/fixtures/offload";
import { projects } from "@/test/fixtures/projects";
import {
  buildRegistration,
  defaultRollName,
  destinationChoices,
  destinationProblem,
  folderProblem,
  planValues,
  rollProblem,
  sourceFromFolder,
  type WizardForm,
} from "./registration";

const project = projects[0];
const source = { name: "A003", path: "/Volumes/A003", format: "red" };
const form = (f: Partial<WizardForm> = {}): WizardForm => ({
  layout: "rules",
  asIsFolder: "",
  roll: "A003",
  camera: null,
  day: null,
  destinations: [],
  folders: [],
  ...f,
});

describe("destinationChoices", () => {
  it("offers the NAS when the project's storage root is mounted, plus shuttles and folders", () => {
    const choices = destinationChoices({
      project,
      source,
      mounts,
      volumes,
      folders: ["/Users/me/backup/"],
    });
    expect(choices.map((c) => [c.label, c.kind, c.root])).toEqual([
      ["NAS", "nas", "/Volumes/WAH-RAID/Projects/WAH-2026-014"],
      ["SHUTTLE_07", "shuttle", "/Volumes/SHUTTLE_07/WAH-2026-014"],
      ["backup", "shuttle", "/Users/me/backup/WAH-2026-014"],
    ]);
  });

  it("leaves the NAS out without a mount, and never offers the source itself", () => {
    const asShuttle = volumes.map((v) => ({ ...v, kind: "shuttle" as const }));
    const choices = destinationChoices({
      project,
      source,
      mounts: [],
      volumes: asShuttle,
      folders: [],
    });
    expect(choices.map((c) => c.key)).toEqual(["/Volumes/SHUTTLE_07", "/Volumes/WAH-RAID"]);
  });

  it("keeps labels unique", () => {
    const choices = destinationChoices({
      project,
      source,
      mounts: [],
      volumes: [],
      folders: ["/a/backup", "/b/backup"],
    });
    expect(choices.map((c) => c.label)).toEqual(["backup", "backup 2"]);
  });
});

describe("buildRegistration", () => {
  const choices = destinationChoices({ project, source, mounts, volumes, folders: [] });
  const build = (
    f: Partial<WizardForm>,
    exclude: string[] = [],
    profileOverrides: Record<string, string> = {},
  ) =>
    buildRegistration({
      project,
      source,
      form: form(f),
      choices,
      reoffload: false,
      exclude,
      profileOverrides,
    });

  it("builds a camera card's POST /offloads body from the chosen destinations", () => {
    const reg = build(
      { roll: " A003 ", camera: "c-a", destinations: ["nas", "/Volumes/SHUTTLE_07"] },
      ["A003/clip1"],
    );
    expect(reg).toEqual({
      project: project.uuid,
      layout: "rules",
      exclude: ["A003/clip1"],
      profile_overrides: {},
      roll_name: "A003",
      camera_uuid: "c-a",
      source_root: "/Volumes/A003",
      volume_name: "A003",
      destinations: [
        { label: "NAS", kind: "nas" },
        { label: "SHUTTLE_07", kind: "shuttle", volume_path: "/Volumes/SHUTTLE_07" },
      ],
      reoffload: false,
    });
  });

  it("leaves the roll, camera and day to the server for as-is", () => {
    const reg = build({
      layout: "as_is",
      asIsFolder: "/Graded//Day 1/",
      camera: "c-a",
      destinations: ["nas"],
    });
    expect(reg).toMatchObject({ layout: "as_is", as_is_folder: "Graded/Day 1" });
    expect(reg).not.toHaveProperty("roll_name");
    expect(reg).not.toHaveProperty("camera_uuid");
    expect(reg).not.toHaveProperty("reoffload");
    expect(build({ layout: "as_is" })).not.toHaveProperty("as_is_folder");
  });

  it("sends the Send to choices for the rules layout only", () => {
    const choice = { "A003/x.R3D": "graded" };
    const rules = build({ roll: "A003", destinations: ["nas"] }, [], choice);
    expect(rules.profile_overrides).toEqual(choice);
    const asIs = build({ layout: "as_is", destinations: ["nas"] }, [], choice);
    expect(asIs).not.toHaveProperty("profile_overrides");
  });

  it("previews with the same values, leaving out an invalid roll name", () => {
    expect(planValues(form({ roll: "-bad", day: "sd-1" }), [])).toEqual({
      layout: "rules",
      roll_name: undefined,
      camera_uuid: null,
      shoot_day_uuid: "sd-1",
      exclude: [],
      profile_overrides: {},
    });
    const choice = { "A003/x.R3D": "graded" };
    expect(planValues(form({ roll: "A003" }), [], choice)).toMatchObject({
      profile_overrides: choice,
    });
    // As-is ignores the rules, so it never sends overrides (the server refuses the mix).
    expect(planValues(form({ layout: "as_is" }), [], choice)).not.toHaveProperty(
      "profile_overrides",
    );
    expect(planValues(form({ layout: "as_is" }), ["x"])).toEqual({
      layout: "as_is",
      as_is_folder: null,
      exclude: ["x"],
    });
  });
});

describe("form checks", () => {
  it("needs a valid roll name (camera card only), a usable folder and a destination", () => {
    expect(rollProblem(form({ roll: "-bad" }))).toMatch(/Roll names/);
    expect(rollProblem(form({ roll: "-bad", layout: "as_is" }))).toBeNull();
    expect(folderProblem("a/../b")).toMatch(/'\.\.'/);
    expect(folderProblem("Graded/Day 1")).toBeNull();
    expect(destinationProblem(form())).toBe("Choose at least one destination.");
    expect(destinationProblem(form({ destinations: ["nas"] }))).toBeNull();
  });

  it("guesses a server-valid roll name from a folder", () => {
    const folder = sourceFromFolder("/Users/me/test_footage/exr/C003C001_250110_R25P/");
    expect(folder).toEqual({
      name: "C003C001_250110_R25P",
      path: "/Users/me/test_footage/exr/C003C001_250110_R25P",
    });
    expect(defaultRollName(folder)).toBe("C003C001_250110_R25P");
    expect(defaultRollName({ name: "My Card (2)", path: "/x" })).toBe("My_Card_2_");
  });
});

describe("applyCopydEvent", () => {
  const jobs = [job({ jobId: "j1" }), job({ jobId: "j2" })];

  it("patches progress in place without a refetch", () => {
    const out = applyCopydEvent(jobs, {
      event: "progress",
      jobId: "j2",
      bytesDone: 400,
      filesDone: 4,
    });
    expect(out.refetch).toBe(false);
    expect(out.jobs?.[1]).toMatchObject({ bytesDone: 400, filesDone: 4 });
    expect(out.jobs?.[0]).toBe(jobs[0]);
  });

  it("patches state changes and refetches", () => {
    const out = applyCopydEvent(jobs, { event: "jobState", jobId: "j1", state: "paused" });
    expect(out).toMatchObject({ refetch: true });
    expect(out.jobs?.[0].state).toBe("paused");
  });

  it("refetches for a job it hasn't seen", () => {
    const out = applyCopydEvent(jobs, { event: "progress", jobId: "new", bytesDone: 1 });
    expect(out).toEqual({ jobs, refetch: true });
  });
});
