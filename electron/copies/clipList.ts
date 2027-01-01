import fs from "node:fs";
import type { CopydClient } from "../copyd/flowContext";
import { readNdjson } from "../copyd/ndjson";

// The copy tool's sorting of a copy's files into clips.

/** A line of its list; the last one has the card's own files instead of a clip. */
export interface ClipLine {
  name?: string;
  /** How the clip was recognised. */
  rule?: string;
  files?: { path: string; role: string }[];
  cardFiles?: { path: string }[];
}

/** An image sequence as one file. */
export interface Sequence {
  /** With a # for each digit of the frame number: `C001.#######.arx`. */
  path: string;
  /** In order. */
  frames: string[];
}

/** The rules whose clips are one file per frame. */
const FRAME_RULES = new Set(["arri", "sequence"]);
const FRAME_NUMBER = /\d+(?=\.[^./]+$)/;

export const hideNumber = (path: string) =>
  path.replace(FRAME_NUMBER, (digits) => "#".repeat(digits.length));

export function sequenceOf({ rule, files = [] }: ClipLine): Sequence | null {
  if (!rule || !FRAME_RULES.has(rule)) return null;
  const frames = files.filter((file) => file.role !== "sidecar").map((file) => file.path);
  return { path: hideNumber(frames[0]), frames };
}

/** The frame numbers of files in order, e.g. `1001-1100,1102`. */
export function frameRanges(frames: string[]): string {
  const spans: number[][] = [];
  for (const frame of frames) {
    const number = Number(FRAME_NUMBER.exec(frame)![0]);
    const last = spans.at(-1);
    if (last && number === last[1] + 1) last[1] = number;
    else spans.push([number, number]);
  }
  return spans.map(([from, to]) => (from === to ? `${from}` : `${from}-${to}`)).join(",");
}

async function read(client: CopydClient, transferLog: string): Promise<ClipLine[]> {
  // Any list of paths can be sorted, so the card isn't needed any more.
  const params = { manifestPath: transferLog };
  const { clipsPath } = await client.request<{ clipsPath: string }>("group", params);
  const lines: ClipLine[] = [];
  try {
    for await (const line of readNdjson(clipsPath)) lines.push(line as ClipLine);
  } finally {
    fs.rmSync(clipsPath, { force: true });
  }
  return lines;
}

let last: Promise<unknown> = Promise.resolve();

/** One at a time: asking twice about one copy writes the same file. */
export function readClips(client: CopydClient, transferLog: string): Promise<ClipLine[]> {
  const next = last.then(() => read(client, transferLog));
  last = next.catch(() => undefined);
  return next;
}
