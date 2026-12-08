import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import type { CardFormat, MountedVolume, VolumeKind } from "../shared/bridge";
import { readSettings } from "./settings";

const run = promisify(execFile);

// Folder markers that identify camera media at the card root. A first pass: the server's
// grouping rules (dev-docs/03) are the source of truth once the manifest is registered.
const CARD_MARKERS: Array<[string, CardFormat]> = [
  ["PRIVATE/M4ROOT", "sony_xavc"],
  ["XDROOT", "sony_xocn"],
  ["CONTENTS/CLIPS001", "canon"],
  ["DCIM", "generic"],
];

async function exists(p: string): Promise<boolean> {
  return fs.access(p).then(
    () => true,
    () => false,
  );
}

async function detectFormat(mount: string): Promise<CardFormat | undefined> {
  const entries = await fs.readdir(mount).catch(() => [] as string[]);
  if (entries.some((e) => e.toUpperCase().endsWith(".RDM"))) return "red";
  if (entries.some((e) => e.toLowerCase().endsWith(".braw"))) return "braw";
  for (const [marker, format] of CARD_MARKERS) {
    if (await exists(path.join(mount, marker))) return format;
  }
  return undefined;
}

async function describe(name: string, mount: string, nasMount: string): Promise<MountedVolume> {
  const stats = await fs.statfs(mount);
  const detected = await detectFormat(mount);
  let kind: VolumeKind = "shuttle";
  if (mount === "/") kind = "internal";
  else if (mount === nasMount) kind = "nas";
  else if (detected) kind = "card";
  return {
    name,
    mount_path: mount,
    kind,
    capacity_bytes: stats.blocks * stats.bsize,
    free_bytes: stats.bavail * stats.bsize,
    detected_format: detected,
  };
}

export async function listVolumes(): Promise<MountedVolume[]> {
  const { nasMountPath } = readSettings();
  const names = (await fs.readdir("/Volumes")).filter((n) => !n.startsWith("."));
  const volumes = await Promise.all(
    names.map(async (name) => {
      const mount = path.join("/Volumes", name);
      const real = await fs.realpath(mount).catch(() => mount);
      return describe(real === "/" ? "Macintosh HD" : name, real, nasMountPath).catch(() => null);
    }),
  );
  return volumes.filter((v): v is MountedVolume => v !== null);
}

export async function ejectVolume(mountPath: string): Promise<void> {
  if (!mountPath.startsWith("/Volumes/")) throw new Error(`Refusing to eject ${mountPath}`);
  await run("/usr/sbin/diskutil", ["eject", mountPath]);
}
