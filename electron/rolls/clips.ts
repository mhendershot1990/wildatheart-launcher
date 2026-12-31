import { createHash } from "node:crypto";
import path from "node:path";
import { STUDIO } from "../../shared/studio";
import { readNdjson } from "../copyd/ndjson";
import type { JsonObject } from "../copyd/types";

// Turns a finished copy into the messages the server records, one per clip.

/** Kept on the copy job, so a roll can be sent again at any time. */
export interface RollTag extends JsonObject {
  home: string;
  location: string;
  folder: string;
  fields: Record<string, string>;
}

export interface ClipMessage {
  id: string;
  type: string;
  belongs_to: string;
  name: string;
  files: Array<{
    location: string;
    path: string;
    size: number;
    checksum: string;
    verified_at: string;
  }>;
  fields: Record<string, string>;
  metadata: JsonObject;
}

interface CopiedFile {
  path: string;
  size: number;
  destinations: Record<string, { state: string; target: string; xxh64: string }>;
}

/** The same id every time for one file of one job, so sending twice never makes two clips. */
export function clipId(jobId: string, file: string): string {
  const hex = createHash("sha256").update(`${jobId}/${file}`).digest("hex");
  // The fixed digits mark it as a custom UUID (version 8).
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `8${hex.slice(13, 16)}`,
    `8${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join("-");
}

async function metadataByFile(file: string): Promise<Map<string, JsonObject>> {
  const found = new Map<string, JsonObject>();
  for await (const line of readNdjson(file)) {
    if (typeof line.path !== "string") continue;
    found.set(line.path, { format: line.format, ...(line.fields as JsonObject) });
  }
  return found;
}

/** One message per clip that was copied and verified. */
export async function clipMessages(
  jobId: string,
  roll: RollTag,
  files: { transferLog: string; metadata: string },
): Promise<ClipMessage[]> {
  const metadata = await metadataByFile(files.metadata);
  const messages: ClipMessage[] = [];
  let verifiedAt = "";
  for await (const line of readNdjson(files.transferLog)) {
    if ("schema" in line) verifiedAt = String(line.finishedAt);
    if (typeof line.path !== "string") continue;
    const file = line as unknown as CopiedFile;
    const copy = Object.values(file.destinations)[0];
    if (copy?.state !== "verified") continue;
    messages.push({
      id: clipId(jobId, file.path),
      type: STUDIO.cameraFiles,
      belongs_to: roll.home,
      name: path.parse(file.path).name,
      files: [
        {
          location: roll.location,
          path: `${roll.folder}/${copy.target}`,
          size: file.size,
          checksum: `xxh64:${copy.xxh64}`,
          verified_at: verifiedAt,
        },
      ],
      fields: roll.fields,
      metadata: metadata.get(file.path) ?? {},
    });
  }
  return messages;
}
