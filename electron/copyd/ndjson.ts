import fs from "node:fs";
import readline from "node:readline";
import type { JsonObject, ManifestFile } from "./types";

// Streaming NDJSON helpers: wah-copyd's manifest, transfer log and metadata files can hold
// 250k lines, so they're read line by line and uploaded in pages, never loaded whole.

/** The server's per-page line limit (schemas/offloads.py PAGE_LINES). */
export const PAGE_LINES = 2_000;
/** Upload pages are capped at 10 MB by the server; stay well under it. */
export const PAGE_BYTES = 8_000_000;

export async function* readNdjson(file: string): AsyncGenerator<JsonObject> {
  const input = fs.createReadStream(file, { encoding: "utf8" });
  const lines = readline.createInterface({ input, crlfDelay: Infinity });
  let number = 0;
  for await (const line of lines) {
    number += 1;
    if (!line.trim()) continue;
    try {
      yield JSON.parse(line) as JsonObject;
    } catch {
      throw new Error(`${file} line ${number} is not valid JSON`);
    }
  }
}

export const isHeader = (line: JsonObject): boolean => "schema" in line;
export const isSummary = (line: JsonObject): boolean => "summary" in line && !("path" in line);

export interface PageOptions {
  maxLines?: number;
  maxBytes?: number;
}

interface Page {
  lines: JsonObject[];
  counted: number;
  bytes: number;
  full: boolean;
}

const newPage = (): Page => ({ lines: [], counted: 0, bytes: 0, full: false });

function addLine(page: Page, line: JsonObject, maxLines: number, maxBytes: number): void {
  page.lines.push(line);
  page.bytes += JSON.stringify(line).length;
  if (!isHeader(line) && !isSummary(line)) page.counted += 1;
  page.full = page.counted >= maxLines || page.bytes >= maxBytes;
}

/**
 * Pages for a header/lines/summary log (transfer log, metadata): the header rides on the first
 * page and the summary on the last, without counting towards `maxLines` (the server allows
 * PAGE_LINES + 2). The summary is what tells the server the upload is complete.
 */
export async function* logPages(
  lines: AsyncIterable<JsonObject>,
  options: PageOptions = {},
): AsyncGenerator<JsonObject[]> {
  const maxLines = options.maxLines ?? PAGE_LINES;
  const maxBytes = options.maxBytes ?? PAGE_BYTES;
  let page = newPage();
  for await (const line of lines) {
    if (page.full && !isSummary(line)) {
      yield page.lines;
      page = newPage();
    }
    addLine(page, line, maxLines, maxBytes);
  }
  if (page.lines.length > 0) yield page.lines;
}

/** Manifest pages for POST /offloads/{uuid}/manifest: file lines only, as {path, size, mtime}. */
export async function* manifestPages(
  lines: AsyncIterable<JsonObject>,
  maxLines = PAGE_LINES,
): AsyncGenerator<Array<{ path: string; size: number; mtime?: string }>> {
  let page: Array<{ path: string; size: number; mtime?: string }> = [];
  for await (const line of lines) {
    if (typeof line.path !== "string") continue; // header / summary
    const entry: { path: string; size: number; mtime?: string } = {
      path: line.path,
      size: Number(line.size ?? 0),
    };
    if (typeof line.mtime === "string") entry.mtime = line.mtime;
    page.push(entry);
    if (page.length >= maxLines) {
      yield page;
      page = [];
    }
  }
  if (page.length > 0) yield page;
}

/** Every file line of a scan's manifest, for the wizard's file list (header and summary skipped). */
export async function readManifestFiles(file: string): Promise<ManifestFile[]> {
  const files: ManifestFile[] = [];
  for await (const line of readNdjson(file)) {
    if (typeof line.path !== "string") continue;
    const entry: ManifestFile = { path: line.path, size: Number(line.size ?? 0) };
    if (typeof line.kind === "string") entry.kind = line.kind;
    if (typeof line.clip === "string") entry.clip = line.clip;
    files.push(entry);
  }
  return files;
}
