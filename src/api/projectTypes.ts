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
  /** The next code from the studio's project code template; null without a template or while
   *  a value it uses is empty. Only a suggestion: the code stays editable. Older servers omit it. */
  suggested_code?: string | null;
}

/** OptionOut: one choice of a `choice` project field. */
export interface ProjectFieldOption {
  uuid: Uuid;
  value: string;
  label: string;
  sort_order: number;
  attributes: Record<string, unknown>;
  /** Code of the field's group this option sits in (e.g. "01_EVENTS"), or null. */
  group: string | null;
  archived_at: string | null;
  version: number;
}

/** GroupOut: a heading the options of a `choice` field are sorted under (e.g. program categories). */
export interface ProjectFieldGroup {
  uuid: Uuid;
  code: string;
  label: string;
  sort_order: number;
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
  /** What the groups are, as a template name (e.g. "category"), or null without groups. */
  group_key: string | null;
  /** e.g. "Program category". */
  group_label: string | null;
  groups: ProjectFieldGroup[];
  options: ProjectFieldOption[];
}
