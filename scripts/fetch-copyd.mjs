#!/usr/bin/env node
// Puts the pinned wah-copyd release (copyd-version.json) into bin/ for electron-builder.
//
//   node scripts/fetch-copyd.mjs                 download from the private copyd repo
//                                                (GH_TOKEN or GITHUB_TOKEN; uses gh if installed)
//   node scripts/fetch-copyd.mjs --from <zip>    use a local wah-copyd-<version>.zip instead
//                                                (checks <zip>.sha256 too when it's next to it)
//
// Fails on any mismatch: zip sha256 vs the pin and vs the release's .sha256 asset, release.json
// version, missing / non-executable / non-universal bin/wah-copyd or bin/ffprobe.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { downloadRelease, extractZip, installStage, verifyZip } from "./copyd/install.mjs";
import { CopydError, parsePin } from "./copyd/verify.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");

function exec(cmd, args, extraEnv = {}) {
  return execFileSync(cmd, args, {
    encoding: "utf8",
    env: { ...process.env, ...extraEnv },
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: 16 * 1024 * 1024,
  });
}

async function obtainZip(pin, from) {
  if (from) {
    const zipPath = path.resolve(from);
    if (!fs.existsSync(zipPath)) throw new CopydError(`--from: ${zipPath} does not exist`);
    verifyZip(pin, zipPath, `${zipPath}.sha256`, { requireShaFile: false });
    return zipPath;
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wah-copyd-dl-"));
  const { zipPath, shaPath } = await downloadRelease(pin, dir, { exec });
  verifyZip(pin, zipPath, shaPath);
  return zipPath;
}

async function main() {
  const { values } = parseArgs({ options: { from: { type: "string" } } });
  const pin = parsePin(fs.readFileSync(path.join(ROOT, "copyd-version.json"), "utf8"));
  console.log(`wah-copyd ${pin.version} from ${values.from ?? pin.repository}`);
  const zipPath = await obtainZip(pin, values.from);
  const stage = extractZip(zipPath, { exec });
  try {
    installStage(stage, path.join(ROOT, "bin"), pin.version, { exec });
  } finally {
    fs.rmSync(stage, { recursive: true, force: true });
  }
  console.log(`OK: bin/wah-copyd and bin/ffprobe (universal), licences in bin/licenses/wah-copyd`);
}

main().catch((error) => {
  const message = error instanceof CopydError ? error.message : (error.stack ?? String(error));
  console.error(`fetch-copyd: ${message}`);
  if (process.env.GITHUB_ACTIONS) console.error(`::error::fetch-copyd: ${error.message}`);
  process.exit(1);
});
