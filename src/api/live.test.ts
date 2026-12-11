import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { invalidateFor } from "./live";
import { keys } from "./keys";

function refetched(type: string, data: unknown = { project: "p-1" }): unknown[] {
  const client = new QueryClient();
  const spy = vi.spyOn(client, "invalidateQueries");
  invalidateFor(client, { type, data });
  return spy.mock.calls.map(([filters]) => filters?.queryKey);
}

describe("live events", () => {
  it("refetches proxy jobs and the project's clips on resolve_job and asset events", () => {
    for (const type of ["resolve_job.queued", "resolve_job.progress", "resolve_job.completed"]) {
      expect(refetched(type)).toEqual([["proxy-jobs"], keys.clips("p-1")]);
    }
    expect(refetched("asset.updated", { project: "p-1", status: "written" })).toEqual([
      ["proxy-jobs"],
      keys.clips("p-1"),
    ]);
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
