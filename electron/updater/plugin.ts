import fs from "node:fs";
import path from "node:path";
import { copyFromNas, type SoftwareRelease } from "./nas";
import { unzip, UpdateRefused, type Exec } from "./verify";

// Resolve plugin install/update. Same idea as resolve-plugin/scripts/install-plugin.mjs (replace
// the com.wildatheart.resolve folder in Resolve's Workflow Integration Plugins folder; Resolve
// loads it on its next start), but from the verified NAS zip and swapped in with renames so a
// failure never leaves a half-copied plugin. The plugin is JavaScript, not code-signed: the
// sha256 from the server is its integrity check.

export const PLUGIN_ID = "com.wildatheart.resolve";
export const PLUGINS_ROOT =
  "/Library/Application Support/Blackmagic Design/DaVinci Resolve/Workflow Integration Plugins";

export interface PluginInstall {
  exec: Exec;
  stagingRoot: string;
  pluginsRoot?: string;
}

function manifestField(xml: string, tag: string): string | null {
  return new RegExp(`<${tag}>\\s*([^<]+?)\\s*</${tag}>`).exec(xml)?.[1] ?? null;
}

/** Version from the installed plugin's manifest.xml, or null if it isn't installed. */
export function installedPluginVersion(pluginsRoot = PLUGINS_ROOT): string | null {
  try {
    const xml = fs.readFileSync(path.join(pluginsRoot, PLUGIN_ID, "manifest.xml"), "utf8");
    return manifestField(xml, "Version");
  } catch {
    return null;
  }
}

function checkManifest(folder: string, version: string): void {
  let xml: string;
  try {
    xml = fs.readFileSync(path.join(folder, "manifest.xml"), "utf8");
  } catch {
    throw new UpdateRefused(`The plugin zip has no ${PLUGIN_ID}/manifest.xml`);
  }
  const id = manifestField(xml, "Id");
  if (id !== PLUGIN_ID) throw new UpdateRefused(`Plugin id ${id} is not ${PLUGIN_ID}`);
  const built = manifestField(xml, "Version");
  if (built !== version)
    throw new UpdateRefused(`Zip holds plugin ${built}, server says ${version}`);
}

/** Moves `incoming` into `target`, keeping the old copy until the move succeeded. */
function swapFolder(incoming: string, target: string): void {
  const previous = `${target}.wah-previous`;
  fs.rmSync(previous, { recursive: true, force: true });
  const hadPrevious = fs.existsSync(target);
  if (hadPrevious) fs.renameSync(target, previous);
  try {
    fs.renameSync(incoming, target);
  } catch (err) {
    if (hadPrevious) fs.renameSync(previous, target);
    throw err;
  }
  fs.rmSync(previous, { recursive: true, force: true });
}

/** Copies, verifies and installs a plugin release. Throws UpdateRefused on any mismatch. */
export async function installPlugin(
  install: PluginInstall,
  release: SoftwareRelease,
  nasMount: string,
): Promise<string> {
  const pluginsRoot = install.pluginsRoot ?? PLUGINS_ROOT;
  if (!fs.existsSync(pluginsRoot)) {
    throw new UpdateRefused(`Resolve's plugin folder is missing: ${pluginsRoot}`);
  }
  const dir = path.join(install.stagingRoot, `plugin-${release.version}`);
  const target = path.join(pluginsRoot, PLUGIN_ID);
  const incoming = path.join(pluginsRoot, `.${PLUGIN_ID}.incoming`);
  try {
    const zip = await copyFromNas(release, nasMount, dir);
    await unzip(install.exec, zip, path.join(dir, "unzipped"));
    const folder = path.join(dir, "unzipped", PLUGIN_ID);
    checkManifest(folder, release.version);
    fs.rmSync(incoming, { recursive: true, force: true });
    fs.cpSync(folder, incoming, { recursive: true });
    swapFolder(incoming, target);
    return target;
  } finally {
    fs.rmSync(incoming, { recursive: true, force: true });
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
