// Copying folders, with or without the server (dev-docs/19): the types the main process and the window share.

import type { ProxyChoice } from "./proxies";

export interface CopyRequest {
  source: string;
  /** The new folder made in each destination. */
  name: string;
  destinations: string[];
}

/** One copy of the source, as it was when the copying ended. */
export interface Backup {
  path: string;
  files: number;
  verified: number;
}

/** A file, or an image sequence as one: a # for each digit of its frame number. */
export interface CopiedFile {
  path: string;
  size: number;
  /** The frames of a sequence, e.g. `1001-1100,1102`. */
  frames?: string;
  /** Why it has no verified backup somewhere. */
  problem?: string;
}

export interface CopyResult {
  backups: Backup[];
  /** Files with a problem first; only the first ones of a big copy. */
  files: CopiedFile[];
  /** How many more there are. */
  hidden: number;
}

/** What is in a source, to decide its rows. */
export interface SourceFolders {
  isCard: boolean;
  folders: string[];
  /** Files at the top, in none of the folders. */
  looseFiles: number;
}

/** One folder to copy where the server says. Type, home and fields come from its choices. */
export interface ServerCopy {
  source: string;
  type: string;
  home: string;
  /** One of the server's paths by name; null for the standard one. */
  pathName: string | null;
  /** One of the server's locations; null for where the files usually go. */
  location: string | null;
  fields: Record<string, string | boolean>;
  /** The server's folder is shared, so the files keep a folder of their own inside it. */
  keepsName: boolean;
  /** What to make from its clips when it is done. */
  proxies?: ProxyChoice;
}

/** Whether a copy's clips are on the server as assets. */
export type Registration =
  | { state: "waiting"; problem?: string }
  | { state: "done"; clips: number }
  | { state: "refused"; problem: string };
