// @vitest-environment node
import { describe, expect, it } from "vitest";
import { canSwapNow, type HelperStatus } from "./swapGuard";

const idle: HelperStatus = { activeJobs: [], spoolPending: 0 };
const guard = (status: Partial<HelperStatus>, senderPending = 0) =>
  canSwapNow({
    helperStatus: async () => ({ ...idle, ...status }),
    senderPending: () => senderPending,
  });

describe("canSwapNow", () => {
  it("allows the swap when the helper is idle and everything is sent", async () => {
    expect(await guard({})).toEqual({ ok: true });
  });

  it("waits while copy jobs are unfinished", async () => {
    const decision = await guard({ activeJobs: [{ id: "J1" }, { id: "J2" }] });
    expect(decision).toEqual({ ok: false, reason: "2 copy jobs not finished" });
  });

  it("waits while events are still queued in the helper or the sender", async () => {
    expect((await guard({ spoolPending: 1 })).reason).toBe("1 event not yet sent to the server");
    expect((await guard({}, 3)).reason).toBe("3 events not yet sent to the server");
  });

  it("treats a helper that doesn't answer as busy", async () => {
    const failing = await canSwapNow({
      helperStatus: async () => Promise.reject(new Error("helper not running")),
      senderPending: () => 0,
    });
    expect(failing.ok).toBe(false);
    expect(failing.reason).toContain("helper not running");
    const silent = await canSwapNow({
      helperStatus: () => new Promise<HelperStatus>(() => undefined),
      senderPending: () => 0,
      timeoutMs: 10,
    });
    expect(silent).toEqual({
      ok: false,
      reason: "couldn't check the copy helper (no answer within 10 ms)",
    });
  });
});
