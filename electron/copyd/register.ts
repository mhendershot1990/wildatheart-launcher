import { base, withRetry, type Ctx } from "./flowContext";
import { manifestPages, readNdjson } from "./ndjson";
import { unwrap, type ApiResult } from "./serverClient";
import type { CommitOut, OffloadEdit, OffloadOut, OffloadRegistration, ScanResult } from "./types";

// Registering a scanned card (dev-docs/03 §1-2): POST /offloads and the manifest pages make a
// `registering` offload ("staged"); PATCH changes its values until the commit; the commit builds
// the plan, or refuses with what's missing. The refusals become messages a person can act on.

/** A registering offload whose manifest is uploaded, and how many pages that took. */
export interface StagedOffload {
  offload: OffloadOut;
  pages: number;
}

type Failed = Extract<ApiResult, { ok: false }>;

async function uploadManifest(ctx: Ctx, uuid: string, manifestPath: string): Promise<number> {
  let page = 0;
  for await (const lines of manifestPages(readNdjson(manifestPath))) {
    page += 1;
    const body = { page, lines };
    const result = await withRetry(() =>
      ctx.server.call("POST", `${base(uuid)}/manifest`, { body }),
    );
    unwrap(result, `Uploading manifest page ${page}`);
    ctx.progress("manifest", { page, files: lines.length });
  }
  return page;
}

/** POST /offloads + every manifest page: the offload stays `registering` until the commit. */
export async function stage(
  ctx: Ctx,
  reg: OffloadRegistration,
  card: ScanResult,
): Promise<StagedOffload> {
  ctx.progress("registering");
  const body = { ...reg, file_count: card.fileCount, bytes: card.totalBytes };
  const key = ctx.newKey();
  const created = await withRetry(() =>
    ctx.server.call("POST", "/api/v1/offloads", { body, idempotencyKey: key }),
  );
  const offload = unwrap<OffloadOut>(created, "Registering the offload");
  const pages = await uploadManifest(ctx, offload.uuid, card.manifestPath);
  return { offload, pages };
}

/** The roll's values that differ from the staged offload's (unchanged ones aren't sent). */
function rollEdit(reg: OffloadRegistration, offload: OffloadOut): OffloadEdit {
  const edit: OffloadEdit = {};
  if (reg.roll_name && reg.roll_name !== offload.roll_name) edit.roll_name = reg.roll_name;
  const wanted = { camera_uuid: reg.camera_uuid, shoot_day_uuid: reg.shoot_day_uuid };
  for (const key of ["camera_uuid", "shoot_day_uuid"] as const) {
    const value = wanted[key] ?? null;
    if (value !== (offload[key] ?? null)) edit[key] = value;
  }
  return edit;
}

/** The PATCH that makes a staged offload match `reg`. */
export function editFor(reg: OffloadRegistration, offload: OffloadOut): OffloadEdit {
  return {
    layout: reg.layout ?? "rules",
    as_is_folder: reg.as_is_folder ?? null,
    exclude: reg.exclude ?? [],
    profile_overrides: reg.layout === "as_is" ? {} : (reg.profile_overrides ?? {}),
    ...rollEdit(reg, offload),
  };
}

export async function update(ctx: Ctx, uuid: string, edit: OffloadEdit): Promise<OffloadOut> {
  const result = await ctx.server.call("PATCH", base(uuid), { body: edit });
  if (!result.ok) throw refusal(result, "Updating the offload");
  return result.data as OffloadOut;
}

export async function commit(
  ctx: Ctx,
  staged: StagedOffload,
  card: ScanResult,
): Promise<CommitOut> {
  ctx.progress("committing", { pages: staged.pages });
  const body = { pages: staged.pages, file_count: card.fileCount, bytes: card.totalBytes };
  const result = await ctx.server.call("POST", `${base(staged.offload.uuid)}/manifest/commit`, {
    body,
  });
  if (!result.ok) throw refusal(result, "Committing the manifest");
  return result.data as CommitOut;
}

const list = (items: string[], max = 3) =>
  items.slice(0, max).join(", ") + (items.length > max ? ` and ${items.length - max} more` : "");

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

function labels(details: Record<string, unknown> | undefined): string[] {
  const variables = Array.isArray(details?.variables) ? details.variables : [];
  return variables.map((v: { label?: unknown; name?: unknown }) => String(v.label ?? v.name));
}

function overrideMessage(error: Failed["error"]): string | null {
  if (error.code !== "unknown_override_path" && error.code !== "invalid_override_profile") {
    return null;
  }
  if (error.code === "unknown_override_path") {
    return `Some "Send to…" choices name files that aren't on the source any more (${list(strings(error.details?.paths))}). Close the wizard and offload the source again.`;
  }
  return `A "Send to…" folder can't be used any more (${list(strings(error.details?.profiles))}): it was archived or changed. Go back to Review and choose another.`;
}

/** What to tell the person when the server refuses the plan (the codes in dev-docs/03 §2). */
export function refusalMessage(error: Failed["error"], what: string): string {
  const details = error.details;
  switch (error.code) {
    case "missing_variables":
      return `The project's folder rules still need: ${list(labels(details), 10)}. Fill them in, then start again.`;
    case "unknown_excluded_path":
      return `Some deselected files or folders aren't on the source any more (${list(strings(details?.paths))}). Close the wizard and offload the source again.`;
    case "plan_target_conflict": {
      const paths = strings(details?.paths);
      return `${paths.length} file(s) would land where another roll's files already are (${list(paths)}). Deselect them, or change the roll, camera or day.`;
    }
    case "offload_already_committed":
      return "This offload was already registered. Close the wizard and find it under Offloads.";
    default:
      return overrideMessage(error) ?? `${what}: ${error.message}`;
  }
}

function refusal(result: Failed, what: string): Error {
  const error = new Error(refusalMessage(result.error, what)) as Error & {
    code?: string;
    status?: number;
  };
  error.code = result.error.code;
  error.status = result.status;
  return error;
}
