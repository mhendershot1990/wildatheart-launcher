// @vitest-environment node
import { describe, expect, it } from "vitest";
import { canSwapNow, type HelperStatus } from "./swapGuard";

const guard = (activeJobs: unknown[]) => canSwapNow({ helperStatus: async () => ({ activeJobs }) });

describe("canSwapNow", () => {
  it("allows the swap when the helper is idle", async () => {
    expect(await guard([])).toEqual({ ok: true });
  });

  it("waits while copies are unfinished", async () => {
    const decision = await guard([{ id: "J1" }, { id: "J2" }]);
    expect(decision).toEqual({ ok: false, reason: "2 copies not finished" });
  });

  it("treats a helper that doesn't answer as busy", async () => {
    const failing = await canSwapNow({
      helperStatus: async () => Promise.reject(new Error("helper not running")),
    });
    expect(failing.ok).toBe(false);
    expect(failing.reason).toContain("helper not running");
    const silent = await canSwapNow({
      helperStatus: () => new Promise<HelperStatus>(() => undefined),
      timeoutMs: 10,
    });
    expect(silent).toEqual({
      ok: false,
      reason: "couldn't check the copy helper (no answer within 10 ms)",
    });
  });
});
