import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { promisify } from "node:util";

// Integrity checks for builds copied from the NAS. Every failure throws UpdateRefused: an
// update is installed only when every check passes.

export type Exec = (file: string, args: string[]) => Promise<{ stdout: string; stderr: string }>;

export const defaultExec: Exec = async (file, args) => {
  const { stdout, stderr } = await promisify(execFile)(file, args, { maxBuffer: 4 * 1024 * 1024 });
  return { stdout: String(stdout), stderr: String(stderr) };
};

export class UpdateRefused extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UpdateRefused";
  }
}

function splitVersion(v: string): { core: number[]; pre: string } {
  const [core, pre = ""] = v.replace(/^v/, "").split("-", 2);
  return { core: core.split(".").map(Number), pre };
}

function comparePre(a: string, b: string): number {
  if (a === b) return 0;
  if (!a) return 1; // a release sorts after its pre-releases
  if (!b) return -1;
  return a < b ? -1 : 1;
}

/** Dotted numeric versions ("0.10.2" > "0.9.9"); a pre-release suffix sorts before the release. */
export function compareVersions(a: string, b: string): number {
  const va = splitVersion(a);
  const vb = splitVersion(b);
  for (let i = 0; i < Math.max(va.core.length, vb.core.length); i += 1) {
    const diff = (va.core[i] ?? 0) - (vb.core[i] ?? 0);
    if (diff !== 0) return Math.sign(diff);
  }
  return comparePre(va.pre, vb.pre);
}

export async function sha256File(file: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk as Buffer);
  return hash.digest("hex");
}

export async function verifySha256(file: string, expected: string): Promise<void> {
  const actual = await sha256File(file);
  if (actual !== expected.trim().toLowerCase()) {
    throw new UpdateRefused(`Checksum mismatch for ${file}: expected ${expected}, got ${actual}`);
  }
}

export async function verifyCodesign(exec: Exec, bundle: string): Promise<void> {
  try {
    await exec("/usr/bin/codesign", ["--verify", "--deep", "--strict", bundle]);
  } catch (err) {
    const detail = (err as { stderr?: string }).stderr?.trim() || (err as Error).message;
    throw new UpdateRefused(`Code signature check failed for ${bundle}: ${detail}`);
  }
}

/** The signing team (codesign -dv prints `TeamIdentifier=…` on stderr), or null if unsigned. */
export async function teamIdentifier(exec: Exec, bundle: string): Promise<string | null> {
  try {
    const { stdout, stderr } = await exec("/usr/bin/codesign", ["-dv", "--verbose=2", bundle]);
    const match = /^TeamIdentifier=(\S+)$/m.exec(`${stderr}\n${stdout}`);
    return match && match[1] !== "not" ? match[1] : null;
  } catch {
    return null;
  }
}

export async function plistValue(exec: Exec, plist: string, key: string): Promise<string> {
  const { stdout } = await exec("/usr/bin/plutil", ["-extract", key, "raw", "-o", "-", plist]);
  return stdout.trim();
}

export async function unzip(exec: Exec, zip: string, dest: string): Promise<void> {
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(dest, { recursive: true });
  try {
    await exec("/usr/bin/ditto", ["-x", "-k", zip, dest]);
  } catch (err) {
    throw new UpdateRefused(`Could not unzip ${zip}: ${(err as Error).message}`);
  }
}
