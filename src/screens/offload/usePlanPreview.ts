import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ApiError, errorMessage } from "@/api/client";
import * as api from "@/api/endpoints";
import { keys } from "@/api/keys";
import type { PlanPreview, PlanPreviewRequest } from "@/api/types";
import type { ManifestFile, RegisteredOffload, ScanSummary } from "../../../shared/copyd";

// The server's copy-plan preview (POST /projects/{uuid}/copy-rules/preview) for the scanned
// source with the wizard's current values. A small source sends its file list inline; a big one
// (more than the endpoint takes) is staged as a registering offload first and previewed by uuid.

/** schemas/copy_preview.py PREVIEW_LINES */
export const PREVIEW_LINES = 20_000;

export const needsStaging = (scan: ScanSummary | undefined) =>
  (scan?.fileCount ?? 0) > PREVIEW_LINES;

interface PreviewInput {
  project: string;
  scan?: ScanSummary;
  files?: ManifestFile[];
  staged?: RegisteredOffload;
  /** layout, roll, camera, day, folder and exclusions (registration.ts planValues). */
  values: Omit<PlanPreviewRequest, "lines" | "offload">;
  enabled: boolean;
}

function manifestOf(input: PreviewInput): Pick<PlanPreviewRequest, "lines" | "offload"> | null {
  if (input.staged) return { offload: input.staged.uuid };
  if (!input.files || needsStaging(input.scan)) return null;
  return { lines: input.files.map((f) => ({ path: f.path, size: f.size })) };
}

export function usePlanPreview(input: PreviewInput) {
  const manifest = manifestOf(input);
  const key = [input.scan?.scanId, input.staged?.uuid ?? null, input.values];
  return useQuery<PlanPreview>({
    queryKey: [...keys.planPreview, input.project, ...key],
    queryFn: () => api.projects.previewPlan(input.project, { ...manifest, ...input.values }),
    enabled: input.enabled && manifest !== null,
    placeholderData: keepPreviousData,
    retry: false,
  });
}

function overrideProblem(err: ApiError): string {
  const list = (key: string) => {
    const items = err.details[key];
    return (Array.isArray(items) ? (items as string[]) : []).slice(0, 3).join(", ");
  };
  if (err.code === "unknown_override_path") {
    return `Some "Send to…" choices name files that aren't on the source (${list("paths")}). Scan the source again.`;
  }
  return `A "Send to…" folder can't be used (${list("profiles")}): choose another, or reset it to the project's rules.`;
}

/** The preview's refusal as something to act on (dev-docs/03 Previewing a plan). */
export function previewProblem(err: unknown): string {
  if (!(err instanceof ApiError)) return errorMessage(err);
  const paths = Array.isArray(err.details.paths) ? (err.details.paths as string[]) : [];
  switch (err.code) {
    case "unknown_excluded_path":
      return `Some deselected items aren't on the source (${paths.slice(0, 3).join(", ")}). Select all and try again, or scan the source again.`;
    case "unknown_override_path":
    case "invalid_override_profile":
      return overrideProblem(err);
    case "profile_not_offloadable":
      return `The project's copy rules can't be used for an offload: ${err.message} Ask an admin to fix the rules, or copy it As-is.`;
    case "offload_already_committed":
      return "This offload was already registered. Close the wizard and find it under Offloads.";
    default:
      return errorMessage(err);
  }
}
