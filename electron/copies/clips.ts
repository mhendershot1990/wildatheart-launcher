import { createHash } from "node:crypto";
import { readNdjson } from "../copyd/ndjson";
import type { JobDetail, JsonObject } from "../copyd/types";

// Turns a finished copy into the messages the server records, one per clip.

/** Kept on the copy job, so its clips can be sent at any time. */
export interface ServerTag extends JsonObject {
  serverUrl: string;
  type: string;
  home: string;
  location: string;
  folder: string;
  fields: Record<string, string | boolean>;
}

export const tagOf = (job: JobDetail) =>
  (job.metadata as { server?: ServerTag } | undefined)?.server;

/** The most files the server takes in one message. */
const FILES_PER_MESSAGE = 1000;

interface FileMessage {
  location: string;
  path: string;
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
  metadata: JsonObject;
}

/** A line of the copy tool's clip list; the last one has the card's own files instead. */
interface ClipLine {
  name?: string;
  files?: { path: string; role: string }[];
  cardFiles?: { path: string }[];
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
  files: { transferLog: string; clips: string; metadata: string },
): AsyncGenerator<ClipMessage> {
  const copied = await linesByPath(files.transferLog, (line) => line as unknown as Copied);
  const metadata = await linesByPath(files.metadata, ({ format, fields }) => ({
    format,
    ...(fields as JsonObject),
  }));

  function fileMessage(path: string, sidecar: boolean): FileMessage {
    const file = copied.get(path);
    const copy = Object.values(file?.destinations ?? {})[0];
    if (!file || copy?.state !== "verified") throw new Error(`${path} was not verified.`);
    return {
      location: tag.location,
      path: `${tag.folder}/${file.target ?? path}`,
      size: file.size,
      checksum: `xxh64:${copy.xxh64}`,
      verified_at: job.finishedAt ?? "",
      sidecar,
    };
  }

  function* clip(name: string, members: { path: string; sidecar: boolean }[]) {
    const described = members.find((m) => metadata.has(m.path));
    // Sidecars first, so they are always in a message with their clip.
    const sorted = [...members].sort((a, b) => Number(b.sidecar) - Number(a.sidecar));
    for (let i = 0; i < sorted.length; i += FILES_PER_MESSAGE) {
      const part = sorted.slice(i, i + FILES_PER_MESSAGE);
      yield {
        id: clipId(job.jobId, members[0].path),
        type: tag.type,
        belongs_to: tag.home,
        name,
        files: part.map((m) => fileMessage(m.path, m.sidecar)),
        fields: tag.fields,
        metadata: (described && metadata.get(described.path)) ?? {},
      };
    }
  }

  for await (const line of readNdjson(files.clips)) {
    const { name, files: members, cardFiles } = line as ClipLine;
    if (name && members) {
      yield* clip(
        name,
        members.map(({ path, role }) => ({ path, sidecar: role === "sidecar" })),
      );
    }
    yield* clip(
      job.label,
      (cardFiles ?? []).map(({ path }) => ({ path, sidecar: true })),
    );
  }
}
