// @vitest-environment node
import { describe, expect, it } from "vitest";
import { findResolve, findWorker, parseScriptingMode } from "./resolveStatus";

const APP = "/Applications/DaVinci Resolve/DaVinci Resolve.app";

describe("parseScriptingMode", () => {
  it("reads System.Scripting.Mode from config.dat", () => {
    // The line as Resolve Studio 20.2 writes it on this team's Macs (scripting Local).
    const dat = "Site.Count = 1\n\nSystem.Scripting.Mode = 2\n\nLocal.GPU.Scopes = 1\n";
    expect(parseScriptingMode(dat)).toEqual({ state: "on", mode: 2 });
    expect(parseScriptingMode("System.Scripting.Mode = 1")).toEqual({ state: "on", mode: 1 });
    expect(parseScriptingMode("System.Scripting.Mode = 0")).toEqual({ state: "off", mode: 0 });
  });

  it("says unknown rather than guessing", () => {
    expect(parseScriptingMode("Site.Count = 1\n")).toEqual({ state: "unknown", mode: null });
    expect(parseScriptingMode("System.Scripting.Mode = 7")).toEqual({ state: "unknown", mode: 7 });
  });
});

describe("process checks", () => {
  const ps = [
    `${APP}/Contents/MacOS/Resolve`,
    `${APP}/Contents/XPCServices/IOXPC.xpc/Contents/MacOS/IOXPC`,
    "/usr/bin/python3 /Users/dit/.venv/bin/wah-resolve-worker --poll-seconds 10",
  ];

  it("finds this bundle's Resolve, and whether it runs headless", () => {
    expect(findResolve(ps, APP)).toEqual({ running: true, headless: false });
    expect(findResolve([`${APP}/Contents/MacOS/Resolve -nogui`], APP)).toEqual({
      running: true,
      headless: true,
    });
    expect(findResolve(ps.slice(1), APP).running).toBe(false);
    expect(findResolve(ps, "/Applications/Other.app").running).toBe(false);
  });

  it("finds the headless worker", () => {
    expect(findWorker(ps)).toBe(true);
    expect(findWorker(ps.slice(0, 2))).toBe(false);
    expect(findWorker(["vim wah-resolve-worker.md"])).toBe(false);
  });
});
