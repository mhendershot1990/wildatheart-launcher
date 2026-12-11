// Downloading and unpacking a wah-copyd release zip into bin/ (used by scripts/fetch-copyd.mjs).
import nodeFs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  BINARIES,
  CopydError,
  checkReleaseJson,
  checkZipEntries,
  parseShaLine,
  sha256File,
  verifyBinaries,
  verifyChecksum,
  zipName,
} from "./verify.mjs";

/** Where the licence files and release.json go; electron-builder ships them as Resources/licenses/wah-copyd. */
export const LICENSES_SUBDIR = path.join("licenses", "wah-copyd");

const NOT_FOUND_HINT =
  "Is the release published (drafts are invisible to a read-only token) and can the token read the repo?";

function hasGh(exec) {
  try {
    exec("gh", ["--version"]);
    return true;
  } catch {
    return false;
  }
}

async function apiDownload({ repository, version, names, dir, token, fetchImpl }) {
  const headers = { Authorization: `Bearer ${token}`, "X-GitHub-Api-Version": "2022-11-28" };
  const url = `https://api.github.com/repos/${repository}/releases/tags/v${version}`;
  const res = await fetchImpl(url, {
    headers: { ...headers, Accept: "application/vnd.github+json" },
  });
  if (!res.ok) {
    throw new CopydError(`GET ${url}: HTTP ${res.status}. ${NOT_FOUND_HINT}`);
  }
  const release = await res.json();
  for (const name of names) {
    const asset = release.assets?.find((a) => a.name === name);
    if (!asset) throw new CopydError(`release v${version} of ${repository} has no asset ${name}`);
    const data = await fetchImpl(asset.url, {
      headers: { ...headers, Accept: "application/octet-stream" },
    });
    if (!data.ok) throw new CopydError(`downloading ${name}: HTTP ${data.status}`);
    nodeFs.writeFileSync(path.join(dir, name), Buffer.from(await data.arrayBuffer()));
  }
}

/**
 * Downloads the pinned zip and its .sha256 asset into `dir` with `gh` when it's installed,
 * else the GitHub REST API. Needs GH_TOKEN or GITHUB_TOKEN with read access to the repo.
 */
export async function downloadRelease(pin, dir, { exec, env = process.env, fetchImpl = fetch }) {
  const token = env.GH_TOKEN || env.GITHUB_TOKEN;
  if (!token) {
    throw new CopydError(
      `GH_TOKEN (or GITHUB_TOKEN) must be set to a token that can read ${pin.repository}`,
    );
  }
  const zip = zipName(pin.version);
  const names = [zip, `${zip}.sha256`];
  if (hasGh(exec)) {
    const patterns = names.flatMap((n) => ["--pattern", n]);
    const args = ["release", "download", `v${pin.version}`, "--repo", pin.repository];
    try {
      exec("gh", [...args, ...patterns, "--dir", dir, "--clobber"], { GH_TOKEN: token });
    } catch (error) {
      const detail = String(error.stderr || error.message).trim();
      throw new CopydError(
        `gh release download v${pin.version} failed: ${detail}. ${NOT_FOUND_HINT}`,
      );
    }
  } else {
    await apiDownload({ ...pin, names, dir, token, fetchImpl });
  }
  return { zipPath: path.join(dir, zip), shaPath: path.join(dir, `${zip}.sha256`) };
}

/** Checks the zip against the pin and (if it exists) its .sha256 file. */
export function verifyZip(pin, zipPath, shaPath, { fs = nodeFs, requireShaFile = true } = {}) {
  const name = zipName(pin.version);
  if (path.basename(zipPath) !== name) {
    throw new CopydError(`expected ${name} (the pinned version), got ${path.basename(zipPath)}`);
  }
  let assetSha;
  if (fs.existsSync(shaPath)) assetSha = parseShaLine(fs.readFileSync(shaPath, "utf8"), name);
  else if (requireShaFile) throw new CopydError(`missing ${path.basename(shaPath)}`);
  else
    console.warn(`warning: no ${path.basename(shaPath)} next to ${zipPath}; checking the pin only`);
  verifyChecksum({ name, actual: sha256File(zipPath, fs), pinned: pin.sha256, assetSha });
}

/** Unzips into a fresh temp folder after checking entry names; returns that folder. */
export function extractZip(zipPath, { exec }) {
  const entries = exec("unzip", ["-Z1", zipPath]).split("\n").filter(Boolean);
  checkZipEntries(entries);
  const stage = nodeFs.mkdtempSync(path.join(os.tmpdir(), "wah-copyd-"));
  exec("unzip", ["-q", zipPath, "-d", stage]);
  return stage;
}

/**
 * Verifies the unpacked release in `stage` and copies it into `binDir`: the two binaries at the
 * top, licences + release.json under licenses/wah-copyd. Re-verifies the installed copies.
 */
export function installStage(stage, binDir, version, { exec, fs = nodeFs }) {
  checkReleaseJson(fs.readFileSync(path.join(stage, "release.json"), "utf8"), version);
  verifyBinaries(path.join(stage, "bin"), { exec, fs });
  const licenses = path.join(binDir, LICENSES_SUBDIR);
  fs.mkdirSync(binDir, { recursive: true });
  fs.rmSync(licenses, { recursive: true, force: true });
  for (const name of BINARIES) {
    fs.rmSync(path.join(binDir, name), { force: true });
    fs.copyFileSync(path.join(stage, "bin", name), path.join(binDir, name));
    fs.chmodSync(path.join(binDir, name), 0o755);
  }
  fs.mkdirSync(licenses, { recursive: true });
  if (fs.existsSync(path.join(stage, "licenses"))) {
    fs.cpSync(path.join(stage, "licenses"), licenses, { recursive: true });
  }
  fs.copyFileSync(path.join(stage, "release.json"), path.join(licenses, "release.json"));
  verifyBinaries(binDir, { exec, fs });
}
