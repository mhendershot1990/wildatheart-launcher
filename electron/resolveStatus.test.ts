// @vitest-environment node
import { expect, it, vi } from "vitest";
import { isRunning, isScriptingOff } from "./resolveStatus";

vi.mock("./settings", () => ({ readSettings: vi.fn() }));

const APP = "/Applications/DaVinci Resolve/DaVinci Resolve.app";

it("only says scripting is off when Resolve's settings do", () => {
  expect(isScriptingOff("Site.Count = 1\n\nSystem.Scripting.Mode = 0\n")).toBe(true);
  expect(isScriptingOff("System.Scripting.Mode = 1")).toBe(false);
  expect(isScriptingOff("System.Scripting.Mode = 2")).toBe(false);
  expect(isScriptingOff("Site.Count = 1\n")).toBe(false);
});

it("finds this bundle's Resolve, with or without a window", () => {
  const helper = `${APP}/Contents/XPCServices/IOXPC.xpc/Contents/MacOS/IOXPC`;
  expect(isRunning([helper, `${APP}/Contents/MacOS/Resolve`], APP)).toBe(true);
  expect(isRunning([`${APP}/Contents/MacOS/Resolve -nogui`], APP)).toBe(true);
  expect(isRunning([helper], APP)).toBe(false);
  expect(isRunning([`${APP}/Contents/MacOS/Resolve`], "/Applications/Other.app")).toBe(false);
});
