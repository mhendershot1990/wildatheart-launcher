import type { ApiErrorBody } from "./bridge";

// What to tell the person when the server refuses a plan (the codes in dev-docs/03 §2).

type Details = Record<string, unknown>;

const list = (items: string[], max = 3) =>
  items.slice(0, max).join(", ") + (items.length > max ? ` and ${items.length - max} more` : "");

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

/** One text of every entry of a details list, e.g. each missing value's label. */
function each(value: unknown, key: string): string[] {
  return Array.isArray(value) ? value.map((v: Details) => String(v[key])) : [];
}

const MESSAGES: Record<string, (d: Details) => string> = {
  missing_variables: (d) =>
    `Still needed: ${list(each(d.variables, "label"), 10)}. Fill them in, then start again.`,
  untagged_files: (d) =>
    `Some files have no tag yet (${list(strings(d.paths))}). Tag them or skip them.`,
  path_needed: (d) =>
    `Pick a path for: ${list(each(d.unplaced, "asset_type"), 10)}. Or leave them in place, or skip them.`,
  workflow_clash: () =>
    "Several workflows want the same files. Pick one for them in Review, or both if they copy to different places.",
  empty_copy_job: (d) =>
    `Nothing to copy for: ${list(strings(d.copy_jobs), 10)}. Remove that workflow, or change the tags.`,
  plan_target_conflict: (d) =>
    `Some files would land in the same place as another file (${list(strings(d.paths))}). Keep their folders, pick another path or skip them.`,
  unknown_tag_path: (d) => gone("tagged", d),
  unknown_excluded_path: (d) => gone("skipped", d),
  path_not_offloadable: (d) =>
    `This path can't be used for an offload${d.path_template ? ` (${String(d.path_template)})` : ""}: it isn't a copy path. Pick another one.`,
  same_location_twice: (d) =>
    `These paths are on the same location: ${list(strings(d.path_templates))}. One copy job writes a file to a location once. Pick one, or use a second workflow.`,
  nothing_waiting: () => "Every file of this offload already has its copy job.",
  offload_already_committed: () =>
    "This offload was already registered. Close the wizard and find it under Offloads.",
};

const gone = (what: string, d: Details) =>
  `Some ${what} files or folders aren't on the source any more (${list(strings(d.paths))}). Close the wizard and offload the source again.`;

type Refusal = Pick<ApiErrorBody, "code" | "message" | "details">;

export function refusalMessage(error: Refusal, what: string): string {
  return MESSAGES[error.code]?.(error.details ?? {}) ?? `${what}: ${error.message}`;
}
