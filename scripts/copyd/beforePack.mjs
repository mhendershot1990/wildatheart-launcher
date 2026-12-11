// electron-builder beforePack hook: no packaged app without the copy helper.
// Fails the build unless bin/wah-copyd and bin/ffprobe exist, are executable and universal
// (run `node scripts/fetch-copyd.mjs` first). WAH_ALLOW_MISSING_COPYD=1 lets a build go ahead
// when they are *absent* (PR CI has no token for the copyd repo); a present-but-broken binary
// still fails. `npm run dev` doesn't package, so it never runs this.
import { execFileSync } from "node:child_process";
import path from "node:path";
import { ALLOW_MISSING_ENV, inspectBinaries } from "./verify.mjs";

const exec = (cmd, args) => execFileSync(cmd, args, { encoding: "utf8" });

/** The decision, separate from electron-builder so it can be tested. Returns a warning or null. */
export function checkBundle(binDir, { env = process.env, ...deps } = {}) {
  const { missing, errors } = inspectBinaries(binDir, { exec, ...deps });
  if (errors.length > 0) throw new Error(`wah-copyd check failed:\n${errors.join("\n")}`);
  if (missing.length === 0) return null;
  const list = missing.join(", ");
  if (env[ALLOW_MISSING_ENV] === "1") {
    return `${ALLOW_MISSING_ENV}=1: packaging WITHOUT the copy helper (missing ${list}). Never ship this build.`;
  }
  throw new Error(
    `wah-copyd check failed: missing ${list}. Run \`node scripts/fetch-copyd.mjs\` ` +
      `(or --from <zip>) first, or set ${ALLOW_MISSING_ENV}=1 for a throwaway build.`,
  );
}

export default async function beforePack(context) {
  const projectDir = context?.packager?.projectDir ?? process.cwd();
  const warning = checkBundle(path.join(projectDir, "bin"));
  if (warning) console.warn(`  • warning: ${warning}`);
}
