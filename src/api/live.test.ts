import { describe, expect, it } from "vitest";
import { affectedKeys } from "./live";
import { keys } from "./keys";

function refetched(type: string, data: unknown = { project: "p-1" }): unknown[] {
  return [...affectedKeys({ type, data })];
}

describe("live events", () => {
  it("refetches Resolve jobs on resolve_job events and clip details on asset events", () => {
    for (const type of ["resolve_job.queued", "resolve_job.progress", "resolve_job.completed"]) {
      expect(refetched(type)).toEqual([["resolve-jobs"]]);
    }
    expect(refetched("asset.updated", { project: "p-1", status: "written" })).toEqual([["clip"]]);
  });

  it("covers every Resolve job query with the resolve_job prefix", () => {
    const [prefix] = refetched("resolve_job.progress") as unknown[][];
    for (const key of [
      keys.resolveJobs("p-1"),
      keys.resolveJobItems("p-1"),
      keys.stationJobs("w"),
    ]) {
      expect(key.slice(0, prefix.length)).toEqual(prefix);
    }
    expect(keys.clip("c-1").slice(0, 1)).toEqual((refetched("asset.updated") as unknown[][])[0]);
  });

  it("refetches offloads and projects on offload, roll and issue events", () => {
    const offloads = [["offloads"], ["offload"], keys.projects];
    expect(refetched("offload.updated")).toEqual(offloads);
    expect(refetched("issue.created")).toEqual(offloads);
    expect(refetched("issue.resolved")).toEqual(offloads);
    expect(refetched("roll.secured")).toEqual([["offloads"], keys.projects]);
    expect(refetched("roll.unsecured")).toEqual([["offloads"], keys.projects]);
  });

  it("refetches one project's clips on clip.updated, and projects on project.updated", () => {
    expect(refetched("clip.updated")).toEqual([keys.clips("p-1")]);
    expect(refetched("clip.updated", {})).toEqual([]);
    expect(refetched("project.updated")).toEqual([keys.projects]);
    expect(refetched("system.backup", { status: "ok" })).toEqual([keys.health]);
  });

  it("ignores the retired proxy_job events and events with no queries", () => {
    expect(refetched("proxy_job.completed")).toEqual([]);
    expect(refetched("software.promoted", { version: "1.2.0" })).toEqual([]);
  });
});
