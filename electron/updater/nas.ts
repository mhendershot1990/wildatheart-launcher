import fs from "node:fs";
import path from "node:path";
import { UpdateRefused, verifySha256 } from "./verify";

// Promoted builds as GET /api/v1/software returns them (server schemas/software.py SoftwareOut),
// and copying one from the NAS into a local staging folder with its size and sha256 checked.

export type SoftwarePackage = "launcher" | "resolve_plugin";

export interface SoftwareRelease {
  uuid: string;
  package: SoftwarePackage | string;
  version: string;
  artifact_name: string;
  /** Relative to the NAS share, e.g. "_WildAtHeart/software/launcher/0.2.0/x.zip". */
  nas_relative_path: string;
  sha256: string;
  size_bytes: number;
  min_server_api: string;
  status: string;
}

/** Absolute path of a release on this workstation's NAS mount; refuses paths that escape it. */
export function nasPath(nasMount: string, release: SoftwareRelease): string {
  const root = path.resolve(nasMount);
  const file = path.resolve(root, release.nas_relative_path);
  if (!file.startsWith(`${root}${path.sep}`) || path.isAbsolute(release.nas_relative_path)) {
    throw new UpdateRefused(`Refusing NAS path outside the share: ${release.nas_relative_path}`);
  }
  return file;
}

/**
 * Copies the release zip from the NAS to `<stagingDir>/<artifact_name>` and checks size and
 * sha256 against what the server says. Returns the local zip path.
 */
export async function copyFromNas(
  release: SoftwareRelease,
  nasMount: string,
  stagingDir: string,
): Promise<string> {
  const source = nasPath(nasMount, release);
  if (!fs.existsSync(source)) {
    throw new UpdateRefused(`${release.package} ${release.version} is not on the NAS at ${source}`);
  }
  fs.mkdirSync(stagingDir, { recursive: true });
  const local = path.join(stagingDir, path.basename(release.artifact_name || source));
  await fs.promises.copyFile(source, local);
  const size = fs.statSync(local).size;
  if (size !== release.size_bytes) {
    fs.rmSync(local, { force: true });
    throw new UpdateRefused(`Size mismatch: expected ${release.size_bytes} bytes, got ${size}`);
  }
  try {
    await verifySha256(local, release.sha256);
  } catch (err) {
    fs.rmSync(local, { force: true });
    throw err;
  }
  return local;
}
