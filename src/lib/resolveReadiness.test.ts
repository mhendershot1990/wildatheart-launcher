import { describe, expect, it } from "vitest";
import { resolveReady, workstations } from "@/test/fixtures/resolve";
import { readiness, type ServerFacts } from "./resolveReadiness";

const facts: ServerFacts = { workstationId: "w-9", station: workstations[0], lastClaim: null };
const state = (r: ReturnType<typeof readiness>, id: string) =>
  r.checks.find((c) => c.id === id)?.state;

describe("readiness", () => {
  it("is ready when everything checks out", () => {
    const r = readiness(resolveReady, facts);
    expect(r.here).toEqual({ ok: true, reason: null });
    expect([r.tone, r.summary]).toEqual(["ok", "Resolve 20.2.0 running"]);
  });

  it("blocks this workstation when Resolve is missing, scripting is off or it isn't a node", () => {
    expect(readiness({ ...resolveReady, installed: false }, facts).here.ok).toBe(false);
    const off = { ...resolveReady, scripting: { state: "off" as const, mode: 0, file: null } };
    expect(readiness(off, facts).here.reason).toMatch(/^External scripting/);
    const notNode = { ...facts, station: { ...workstations[0], is_render_node: false } };
    expect(readiness(resolveReady, notNode).here.reason).toMatch(/isn't a render node/);
    expect(readiness(resolveReady, { ...facts, workstationId: "" }).here.ok).toBe(false);
  });

  it("only warns when Resolve or the worker isn't running, or a fact is unknown", () => {
    const idle = { ...resolveReady, running: false, workerRunning: false };
    const r = readiness(idle, { ...facts, station: undefined });
    expect(r.here.ok).toBe(true);
    expect([r.tone, state(r, "running"), state(r, "worker")]).toEqual(["warn", "warn", "warn"]);
    expect(state(r, "render_node")).toBe("unknown");
  });
});
