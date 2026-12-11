import fs from "node:fs";
import path from "node:path";

// Where the bundled helper lives. Packaged: electron-builder copies bin/wah-copyd and
// bin/ffprobe into Contents/Resources/bin (extraResources); the helper finds ffprobe next to
// itself. Development: WAH_COPYD_PATH, else <app>/bin/wah-copyd if someone dropped a build there,
// else a release build in a copy-manager checkout next to the wildatheart one
// (<app>/../../copy-manager/.build/release/wah-copyd).

export const COPYD_ENV = "WAH_COPYD_PATH";
const DEV_SIBLING_BUILD = "../../copy-manager/.build/release/wah-copyd";

export interface LocateInput {
  isPackaged: boolean;
  /** process.resourcesPath */
  resourcesPath: string;
  /** app.getAppPath() — the project root in development. */
  appPath: string;
  env?: NodeJS.ProcessEnv;
  isExecutable?: (file: string) => boolean;
}

function executable(file: string): boolean {
  try {
    fs.accessSync(file, fs.constants.X_OK);
    return fs.statSync(file).isFile();
  } catch {
    return false;
  }
}

/** Candidate paths in priority order (exposed for error messages and tests). */
export function copydCandidates(input: LocateInput): string[] {
  const override = (input.env ?? process.env)[COPYD_ENV];
  const candidates: string[] = [];
  if (override) candidates.push(path.resolve(override));
  if (input.isPackaged) candidates.push(path.join(input.resourcesPath, "bin", "wah-copyd"));
  else {
    candidates.push(path.join(input.appPath, "bin", "wah-copyd"));
    candidates.push(path.resolve(input.appPath, DEV_SIBLING_BUILD));
  }
  return candidates;
}

/** The helper's path, or null when none of the candidates is an executable file. */
export function locateCopyd(input: LocateInput): string | null {
  const check = input.isExecutable ?? executable;
  return copydCandidates(input).find((file) => check(file)) ?? null;
}
