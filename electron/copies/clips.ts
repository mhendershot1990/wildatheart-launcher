import { createHash } from "node:crypto";
import path from "node:path";
import { readNdjson } from "../copyd/ndjson";
import type { JobDetail, JsonObject } from "../../shared/copyd";
import type { ProxyChoice } from "../../shared/proxies";
import { type ClipLine, frameRanges, hideNumber, sequenceOf } from "./clipList";

// Turns a finished copy into the messages the server records, one per clip.

/** Kept on the copy job, so its clips can be sent at any time. */
export interface ServerTag extends JsonObject {
  serverUrl: string;
  type: string;
  home: string;
  location: string;
  folder: string;
  pathName: string | null;
  fields: Record<string, string | boolean>;
  /** What to make from the clips afterwards. */
  proxies?: ProxyChoice & JsonObject;
}

export const tagOf = (job: JobDetail) =>
  (job.metadata as { server?: ServerTag } | undefined)?.server;

/** The most files the server takes in one message. */
const FILES_PER_MESSAGE = 1000;

interface FileMessage {
  location: string;
  path: string;
  /** Only for an image sequence. */
  frames?: string;
  size: number;
  checksum: string;
  verified_at: string;
  sidecar: boolean;
}

export interface ClipMessage {
  id: string;
  type: string;
  belongs_to: string;
  name: string;
  files: FileMessage[];
  fields: ServerTag["fields"];
  path_name: string | null;
  location: string;
  metadata: JsonObject;
}

interface Copied {
  size: number;
  target?: string;
  destinations: Record<string, { state: string; xxh64: string }>;
}

/** The same id every time for one clip of one copy, so sending twice never makes two. */
export function clipId(jobId: string, firstFile: string): string {
  const hex = createHash("sha256").update(`${jobId}/${firstFile}`).digest("hex");
  // The fixed digits mark it as a custom UUID (version 8).
  const parts = [hex.slice(0, 8), hex.slice(8, 12), `8${hex.slice(13, 16)}`];
  return [...parts, `8${hex.slice(17, 20)}`, hex.slice(20, 32)].join("-");
}

async function linesByPath<T>(file: string, read: (line: JsonObject) => T) {
  const found = new Map<string, T>();
  for await (const line of readNdjson(file)) {
    if (typeof line.path === "string") found.set(line.path, read(line));
  }
  return found;
}

export async function* clipMessages(
  job: JobDetail,
  tag: ServerTag,
  files: { transferLog: string; clips: ClipLine[]; metadata: string },
): AsyncGenerator<ClipMessage> {
  const copied = await linesByPath(files.transferLog, (line) => line as unknown as Copied);
  const metadata = await linesByPath(files.metadata, ({ format, fields }) => ({
    format,
    ...(fields as JsonObject),
  }));

  function verified(path: string) {
    const file = copied.get(path);
    const copy = Object.values(file?.destinations ?? {})[0];
    if (!file || copy?.state !== "verified") throw new Error(`${path} was not verified.`);
    return { target: file.target ?? path, size: file.size, xxh64: copy.xxh64 };
  }

  const fileMessage = (target: string, size: number, checksum: string): FileMessage => ({
    location: tag.location,
    path: `${tag.folder}/${target}`,
    size,
    checksum,
    verified_at: job.finishedAt ?? "",
    sidecar: false,
  });

  function single(path: string): FileMessage {
    const { target, size, xxh64 } = verified(path);
    return fileMessage(target, size, `xxh64:${xxh64}`);
  }

  /** Its checksum is made from the name and checksum of every frame. */
  function sequence(frames: string[]): FileMessage {
    const hash = createHash("sha256");
    let total = 0;
    for (const frame of frames) {
      const { target, size, xxh64 } = verified(frame);
      hash.update(`${path.posix.basename(target)} ${xxh64}\n`);
      total += size;
    }
    const target = hideNumber(verified(frames[0]).target);
    const message = fileMessage(target, total, `frames-sha256:${hash.digest("hex")}`);
    return { ...message, frames: frameRanges(frames) };
  }

  function* messages(name: string, paths: string[], sent: FileMessage[]) {
    const described = paths.find((path) => metadata.has(path));
    for (let i = 0; i < sent.length; i += FILES_PER_MESSAGE) {
      yield {
        id: clipId(job.jobId, paths[0]),
        type: tag.type,
        belongs_to: tag.home,
        name,
        files: sent.slice(i, i + FILES_PER_MESSAGE),
        fields: tag.fields,
        path_name: tag.pathName,
        location: tag.location,
        metadata: (described && metadata.get(described)) ?? {},
      };
    }
  }

  const sidecars = (paths: string[]) => paths.map((path) => ({ ...single(path), sidecar: true }));

  for (const clip of files.clips) {
    const { name, files: members = [], cardFiles = [] } = clip;
    if (name) {
      const beside = members.filter((m) => m.role === "sidecar").map((m) => m.path);
      const own = members.filter((m) => m.role !== "sidecar").map((m) => m.path);
      const media = sequenceOf(clip) ? [sequence(own)] : own.map(single);
      // Sidecars first, so they are always in a message with their clip.
      const paths = members.map((m) => m.path);
      yield* messages(name, paths, [...sidecars(beside), ...media]);
    }
    const index = cardFiles.map((file) => file.path);
    yield* messages(job.label, index, sidecars(index));
  }
}
