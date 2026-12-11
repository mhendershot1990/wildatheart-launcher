// @vitest-environment node
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyStagedLauncher, bundleOf, stageLauncher, SWAP_SCRIPT } from "./launcher";
import { copyFromNas, nasPath, type SoftwareRelease } from "./nas";
import { installedPluginVersion, installPlugin, PLUGIN_ID } from "./plugin";
import { compareVersions, teamIdentifier, UpdateRefused, type Exec } from "./verify";

let root: string;
let nas: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "wah-updater-"));
  nas = path.join(root, "nas");
  fs.mkdirSync(nas);
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

/** Puts a fake zip on the NAS and returns the matching release record. */
function publish(pkg: string, version: string, content = `zip-${version}`): SoftwareRelease {
  const rel = `_WildAtHeart/software/${pkg}/${version}/${pkg}-${version}.zip`;
  fs.mkdirSync(path.dirname(path.join(nas, rel)), { recursive: true });
  fs.writeFileSync(path.join(nas, rel), content);
  return {
    uuid: "u",
    package: pkg,
    version,
    artifact_name: path.basename(rel),
    nas_relative_path: rel,
    sha256: createHash("sha256").update(content).digest("hex"),
    size_bytes: Buffer.byteLength(content),
    min_server_api: "1.0",
    status: "promoted",
  };
}

interface FakeExecOptions {
  unpack: (dest: string) => void;
  plist?: Record<string, string>;
  teams?: Record<string, string | null>;
  codesignFails?: boolean;
}

type Out = { stdout: string; stderr: string };
const none: Out = { stdout: "", stderr: "" };

function codesign(o: FakeExecOptions, args: string[]): Out {
  if (args[0] === "-dv") {
    const team = o.teams?.[args[2]] ?? null;
    return { stdout: "", stderr: `Identifier=x\nTeamIdentifier=${team ?? "not set"}\n` };
  }
  if (o.codesignFails) {
    throw Object.assign(new Error("failed"), { stderr: "a sealed resource is missing" });
  }
  return none;
}

function fakeExec(o: FakeExecOptions): Exec & { calls: string[][] } {
  const calls: string[][] = [];
  const tools: Record<string, (args: string[]) => Out> = {
    "/usr/bin/ditto": (args) => {
      o.unpack(args[3]);
      return none;
    },
    "/usr/bin/plutil": (args) => ({ stdout: `${o.plist?.[args[1]] ?? ""}\n`, stderr: "" }),
    "/usr/bin/codesign": (args) => codesign(o, args),
  };
  const exec = vi.fn(async (file: string, args: string[]) => {
    calls.push([file, ...args]);
    return (tools[file] ?? (() => none))(args);
  });
  return Object.assign(exec, { calls });
}

describe("verify helpers", () => {
  it("compares versions numerically, pre-releases first", () => {
    expect(compareVersions("0.10.0", "0.9.9")).toBe(1);
    expect(compareVersions("v1.2", "1.2.0")).toBe(0);
    expect(compareVersions("1.2.0-beta.1", "1.2.0")).toBe(-1);
  });

  it("reads the signing team, null when unsigned", async () => {
    const exec = fakeExec({ unpack: () => undefined, teams: { "/A.app": "ABCDE12345" } });
    expect(await teamIdentifier(exec, "/A.app")).toBe("ABCDE12345");
    expect(await teamIdentifier(exec, "/B.app")).toBeNull();
  });
});

describe("copyFromNas", () => {
  it("copies and verifies a release", async () => {
    const release = publish("launcher", "0.2.0");
    const local = await copyFromNas(release, nas, path.join(root, "stage"));
    expect(fs.readFileSync(local, "utf8")).toBe("zip-0.2.0");
  });

  it("refuses a checksum or size mismatch and paths outside the share", async () => {
    const release = publish("launcher", "0.2.0");
    const stage = path.join(root, "stage");
    await expect(copyFromNas({ ...release, sha256: "0".repeat(64) }, nas, stage)).rejects.toThrow(
      "Checksum mismatch",
    );
    await expect(copyFromNas({ ...release, size_bytes: 1 }, nas, stage)).rejects.toThrow(
      "Size mismatch",
    );
    expect(fs.readdirSync(stage)).toEqual([]);
    expect(() => nasPath(nas, { ...release, nas_relative_path: "../etc/passwd" })).toThrow(
      UpdateRefused,
    );
  });
});

describe("stageLauncher", () => {
  const appName = "Wild at Heart Launcher.app";
  const unpack = (dest: string) =>
    fs.mkdirSync(path.join(dest, appName, "Contents"), { recursive: true });

  function setup(overrides: Partial<FakeExecOptions> = {}) {
    const appBundle = path.join(root, "Applications", appName);
    fs.mkdirSync(appBundle, { recursive: true });
    const stagingRoot = path.join(root, "updates");
    const staged = path.join(stagingRoot, "launcher-0.2.0", "app", appName);
    const exec = fakeExec({
      unpack,
      plist: {
        CFBundleIdentifier: "film.wildatheart.launcher",
        CFBundleShortVersionString: "0.2.0",
      },
      teams: { [appBundle]: "TEAM1", [staged]: "TEAM1" },
      ...overrides,
    });
    const install = { exec, appBundle, bundleId: "film.wildatheart.launcher", stagingRoot };
    return { install, exec, appBundle, staged };
  }

  it("stages a verified build and writes the swap script", async () => {
    const { install, exec, staged } = setup();
    const result = await stageLauncher(install, publish("launcher", "0.2.0"), nas);
    expect(result.stagedApp).toBe(staged);
    expect(fs.readFileSync(result.script, "utf8")).toBe(SWAP_SCRIPT);
    expect(exec.calls).toContainEqual([
      "/usr/bin/codesign",
      "--verify",
      "--deep",
      "--strict",
      staged,
    ]);
  });

  it.each([
    ["a bad signature", { codesignFails: true }, "Code signature check failed"],
    ["another team", { teams: {} }, "isn't signed"],
    [
      "the wrong version",
      { plist: { CFBundleIdentifier: "film.wildatheart.launcher" } },
      "server says 0.2.0",
    ],
    ["another app", { plist: { CFBundleIdentifier: "com.evil" } }, "Bundle id com.evil"],
  ])("refuses %s and leaves nothing staged", async (_name, overrides, message) => {
    const { install } = setup(overrides as Partial<FakeExecOptions>);
    await expect(stageLauncher(install, publish("launcher", "0.2.0"), nas)).rejects.toThrow(
      message,
    );
    expect(fs.readdirSync(install.stagingRoot)).toEqual([]);
  });

  it("refuses a build signed by a different team", async () => {
    const { install, appBundle } = setup();
    install.exec = fakeExec({
      unpack,
      plist: {
        CFBundleIdentifier: "film.wildatheart.launcher",
        CFBundleShortVersionString: "0.2.0",
      },
      teams: { [appBundle]: "TEAM1" },
    });
    await expect(stageLauncher(install, publish("launcher", "0.2.0"), nas)).rejects.toThrow(
      "Signed by team null, expected TEAM1",
    );
  });
});

describe("applying a staged launcher", () => {
  it("starts the swap script detached with pid, target and staged app", () => {
    const spawn = vi.fn();
    const staged = { version: "0.2.0", stagedApp: "/s/X.app", script: "/s/swap.sh" };
    applyStagedLauncher(staged, "/Applications/X.app", { pid: 42, relaunch: true, spawn });
    expect(spawn).toHaveBeenCalledWith("/bin/bash", [
      "/s/swap.sh",
      "42",
      "/Applications/X.app",
      "/s/X.app",
      "1",
    ]);
    expect(bundleOf("/Applications/X.app/Contents/MacOS/X")).toBe("/Applications/X.app");
  });

  it("swap script is valid bash", () => {
    const script = path.join(root, "swap.sh");
    fs.writeFileSync(script, SWAP_SCRIPT);
    expect(() => execFileSync("/bin/bash", ["-n", script])).not.toThrow();
  });
});

describe("installPlugin", () => {
  const manifest = (id: string, version: string) =>
    `<BlackmagicDesign><Plugin><Id>${id}</Id><Version>${version}</Version></Plugin></BlackmagicDesign>`;

  function pluginExec(id: string, version: string) {
    return fakeExec({
      unpack: (dest) => {
        fs.mkdirSync(path.join(dest, PLUGIN_ID), { recursive: true });
        fs.writeFileSync(path.join(dest, PLUGIN_ID, "manifest.xml"), manifest(id, version));
      },
    });
  }

  it("replaces the installed plugin and reports its version", async () => {
    const pluginsRoot = path.join(root, "plugins");
    fs.mkdirSync(path.join(pluginsRoot, PLUGIN_ID), { recursive: true });
    fs.writeFileSync(
      path.join(pluginsRoot, PLUGIN_ID, "manifest.xml"),
      manifest(PLUGIN_ID, "0.1.0"),
    );
    fs.writeFileSync(path.join(pluginsRoot, PLUGIN_ID, "stale.js"), "");
    expect(installedPluginVersion(pluginsRoot)).toBe("0.1.0");
    const install = {
      exec: pluginExec(PLUGIN_ID, "0.2.0"),
      stagingRoot: path.join(root, "u"),
      pluginsRoot,
    };
    await installPlugin(install, publish("resolve_plugin", "0.2.0"), nas);
    expect(installedPluginVersion(pluginsRoot)).toBe("0.2.0");
    expect(fs.readdirSync(pluginsRoot)).toEqual([PLUGIN_ID]);
    expect(fs.existsSync(path.join(pluginsRoot, PLUGIN_ID, "stale.js"))).toBe(false);
  });

  it("refuses a zip whose manifest doesn't match, keeping the old plugin", async () => {
    const pluginsRoot = path.join(root, "plugins");
    fs.mkdirSync(path.join(pluginsRoot, PLUGIN_ID), { recursive: true });
    fs.writeFileSync(
      path.join(pluginsRoot, PLUGIN_ID, "manifest.xml"),
      manifest(PLUGIN_ID, "0.1.0"),
    );
    const install = {
      exec: pluginExec(PLUGIN_ID, "9.9.9"),
      stagingRoot: path.join(root, "u"),
      pluginsRoot,
    };
    await expect(installPlugin(install, publish("resolve_plugin", "0.2.0"), nas)).rejects.toThrow(
      "server says 0.2.0",
    );
    expect(installedPluginVersion(pluginsRoot)).toBe("0.1.0");
  });
});
