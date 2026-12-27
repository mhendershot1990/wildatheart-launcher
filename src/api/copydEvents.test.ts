import { describe, expect, it } from "vitest";
import { job } from "@/test/fixtures/offload";
import { applyCopydEvent } from "./copyd";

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
