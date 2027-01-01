import path from "node:path";
import type { ClipMessage } from "../copies/clips";
import type { RenderClip } from "./resolve";

// The camera files that proxies are made from, where they were copied to.

export interface Footage {
  /** The clip's id on the server. */
  clip: string;
  name: string;
  file: string;
  /** Only for an image sequence, e.g. `1001-1100,1102`. */
  frames?: string;
}

/** One for each file to make of a clip. RED's parts are one clip to Resolve, so the first will do. */
export function footageOf(message: ClipMessage, folder: string, copiedTo: string): Footage[] {
  const own = message.files.filter((file) => !file.sidecar);
  const red = own
    .filter((file) => /\.r3d$/i.test(file.path))
    .sort((a, b) => (a.path < b.path ? -1 : 1));
  return (red.length > 0 ? red.slice(0, 1) : own).map((file) => ({
    clip: message.id,
    name: message.name,
    file: copiedTo + file.path.slice(folder.length),
    ...(file.frames && { frames: file.frames }),
  }));
}

/** "A001.####.arx" is "A001.%04d.arx" to Resolve. */
export function toRenderClip({ file, frames }: Footage, folder: string): RenderClip {
  if (!frames) return { file, folder };
  const numbers = frames.split(/[-,]/).map(Number);
  const FilePath = file.replace(/#+/, (hashes) => `%0${hashes.length}d`);
  return {
    file,
    folder,
    sequence: { FilePath, StartIndex: numbers[0], EndIndex: numbers.at(-1)! },
  };
}

/** The name its proxy starts with: "A001.####.arx" is A001. */
export const stemOf = ({ file }: Footage) => path.parse(file).name.replace(/[._]?#+$/, "");
