// Copying folders with no server (dev-docs/19): the types the main process and the window share.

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

export interface CopiedFile {
  path: string;
  size: number;
  /** Why it has no verified backup somewhere. */
  problem?: string;
}

export interface CopyResult {
  backups: Backup[];
  /** Files with a problem first; only the first ones of a big copy. */
  files: CopiedFile[];
  fileCount: number;
}
