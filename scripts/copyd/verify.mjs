// Verification steps shared by scripts/fetch-copyd.mjs and the electron-builder beforePack guard.
// Every function takes its side effects (`exec`, `fs`) as arguments so the tests can fake them.
import crypto from "node:crypto";
import nodeFs from "node:fs";
import path from "node:path";

/** The two Mach-O files the launcher ships in Contents/Resources/bin. */
export const BINARIES = ["wah-copyd", "ffprobe"];
/** Both must contain these slices: the launcher is a universal app. */
export const REQUIRED_ARCHS = ["arm64", "x86_64"];
/** Set to 1 to let a package build go ahead without the helper (PR CI only). */
export const ALLOW_MISSING_ENV = "WAH_ALLOW_MISSING_COPYD";

const SEMVER = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;
const SHA256 = /^[0-9a-f]{64}$/;
const REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

export class CopydError extends Error {
  name = "CopydError";
}

const PIN_FIELDS = [
  ["repository", REPO, 'must be "owner/name"'],
  ["version", SEMVER, "must be an exact X.Y.Z"],
  ["sha256", SHA256, "must be 64 lowercase hex characters"],
];

/** Reads and validates copyd-version.json: `{repository, version, sha256}`, exact values only. */
export function parsePin(text) {
  let pin;
  try {
    pin = JSON.parse(text);
  } catch (error) {
    throw new CopydError(`copyd-version.json is not valid JSON: ${error.message}`);
  }
  for (const [field, pattern, rule] of PIN_FIELDS) {
    const value = pin?.[field];
    if (typeof value !== "string" || !pattern.test(value)) {
      throw new CopydError(`copyd-version.json: ${field} ${rule}, got ${JSON.stringify(value)}`);
    }
  }
  return { repository: pin.repository, version: pin.version, sha256: pin.sha256 };
}

export function zipName(version) {
  return `wah-copyd-${version}.zip`;
}

/** Parses a `shasum -a 256` line (`<hex>  <name>`) and checks that it names `expectedName`. */
export function parseShaLine(text, expectedName) {
  const match = /^([0-9a-fA-F]{64}) [ *](.+)$/.exec(text.trim());
  if (!match) throw new CopydError(`${expectedName}.sha256 is not "<sha256>  <name>"`);
  const [, hex, name] = match;
  if (name !== expectedName) {
    throw new CopydError(`${expectedName}.sha256 is for "${name}", not ${expectedName}`);
  }
  return hex.toLowerCase();
}

export function sha256File(file, fs = nodeFs) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

/**
 * The zip's sha256 must equal the pinned one and, when given, the release's .sha256 asset.
 * Pass `assetSha` as undefined only for a local `--from` zip without a sibling .sha256 file.
 */
export function verifyChecksum({ name, actual, pinned, assetSha }) {
  if (actual !== pinned) {
    throw new CopydError(
      `${name}: sha256 ${actual} does not match copyd-version.json (${pinned}). ` +
        "Either the download is not the pinned release or the pin is wrong.",
    );
  }
  if (assetSha !== undefined && assetSha !== actual) {
    throw new CopydError(
      `${name}: sha256 ${actual} does not match the release's .sha256 asset (${assetSha})`,
    );
  }
}

/** Rejects zip entries that could write outside the extraction folder. */
export function checkZipEntries(entries) {
  for (const entry of entries) {
    const normal = path.posix.normalize(entry);
    if (entry.startsWith("/") || normal === ".." || normal.startsWith("../")) {
      throw new CopydError(`zip entry "${entry}" escapes the extraction folder`);
    }
  }
  for (const required of [...BINARIES.map((b) => `bin/${b}`), "release.json"]) {
    if (!entries.includes(required)) throw new CopydError(`zip has no ${required}`);
  }
}

/** release.json inside the zip must name the pinned version. */
export function checkReleaseJson(text, version) {
  let release;
  try {
    release = JSON.parse(text);
  } catch {
    throw new CopydError("release.json in the zip is not valid JSON");
  }
  if (release.version !== version) {
    throw new CopydError(
      `release.json says ${release.version}, copyd-version.json pins ${version}`,
    );
  }
  return release;
}

function isExecutableFile(file, fs) {
  try {
    fs.accessSync(file, fs.constants.X_OK);
    return fs.statSync(file).isFile();
  } catch {
    return false;
  }
}

/** `lipo -archs` output → the slices that are missing (empty when the binary is universal). */
export function missingArchs(lipoOutput) {
  const archs = lipoOutput.trim().split(/\s+/);
  return REQUIRED_ARCHS.filter((arch) => !archs.includes(arch));
}

/**
 * Problems with bin/wah-copyd and bin/ffprobe in `binDir`: missing, not executable, or not
 * universal. Returns `{missing, errors}` so the guard can tell "absent" from "broken".
 * `exec(cmd, args)` returns stdout and throws on a non-zero exit.
 */
export function inspectBinaries(binDir, { exec, fs = nodeFs }) {
  const missing = [];
  const errors = [];
  for (const name of BINARIES) {
    const file = path.join(binDir, name);
    if (!fs.existsSync(file)) {
      missing.push(file);
      continue;
    }
    if (!isExecutableFile(file, fs)) {
      errors.push(`${file} is not an executable file`);
      continue;
    }
    errors.push(...archErrors(file, exec));
  }
  return { missing, errors };
}

function archErrors(file, exec) {
  let output;
  try {
    output = exec("lipo", ["-archs", file]);
  } catch (error) {
    return [`lipo -archs ${file} failed: ${error.message}`];
  }
  const lacking = missingArchs(output);
  if (lacking.length === 0) return [];
  return [`${file} is not universal: has "${output.trim()}", missing ${lacking.join(", ")}`];
}

/** Throws unless both binaries are present, executable and universal. */
export function verifyBinaries(binDir, deps) {
  const { missing, errors } = inspectBinaries(binDir, deps);
  const problems = [...missing.map((file) => `${file} is missing`), ...errors];
  if (problems.length > 0) throw new CopydError(problems.join("\n"));
}
