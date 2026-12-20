// Project fields and the New project folder preview (server schemas/project_fields.py,
// schemas/projects.py). Re-exported from ./types.

import type { Uuid } from "./types";

/** ProjectFolderPreviewRequest: the New project form so far; every part optional. */
export interface ProjectFolderPreviewRequest {
  code?: string | null;
  name?: string | null;
  root_path?: string | null;
  fields: Record<string, string | number>;
}

/** ProjectFolderPreview: where the project folder would go. Creates nothing. */
export interface ProjectFolderPreview {
  storage_root: string;
  storage_root_label: string;
  /** From the top of the drive; null until nothing is missing. */
  root_path: string | null;
  /** Template values not given yet, e.g. "program" or "publish_date". */
  missing: string[];
  problem: string | null;
  /** Another project already uses this folder. */
  taken: boolean;
}

/** OptionOut: one choice of a `choice` project field. */
export interface ProjectFieldOption {
  uuid: Uuid;
  value: string;
  label: string;
  sort_order: number;
  attributes: Record<string, unknown>;
  archived_at: string | null;
  version: number;
}

/** ProjectFieldOut: an admin-defined project field (Admin → Project fields). */
export interface ProjectField {
  uuid: Uuid;
  key: string;
  label: string;
  field_type: "text" | "date" | "choice" | "number";
  required: boolean;
  pattern: string | null;
  sort_order: number;
  archived_at: string | null;
  version: number;
  options: ProjectFieldOption[];
}
