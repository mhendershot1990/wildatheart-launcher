import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ApiError, errorMessage } from "@/api/client";
import * as api from "@/api/endpoints";
import { keys } from "@/api/keys";
import type { Offload, PlanPreview, PlanPreviewRequest } from "@/api/types";
import type { ManifestFile, ScanSummary } from "../../../shared/copyd";
import { refusalMessage } from "../../../shared/refusals";
import type { PlanValues } from "./registration";

// The server's copy-plan preview (POST /projects/{uuid}/copy-plan/preview) with the wizard's
// current values. A small source sends its file list inline; a big one is registered first and
// previewed by uuid, and so are the waiting files of an offload.

/** schemas/copy_preview.py PREVIEW_LINES */
export const PREVIEW_LINES = 20_000;

export const isBig = (scan: ScanSummary | undefined) => (scan?.fileCount ?? 0) > PREVIEW_LINES;

interface PreviewInput {
  project: string;
  scan?: ScanSummary;
  files?: ManifestFile[];
  /** The registered offload to preview instead of `files`. */
  offload?: string;
  values: PlanValues;
  enabled: boolean;
}

function manifestOf(input: PreviewInput): Pick<PlanPreviewRequest, "lines" | "offload"> | null {
  if (input.offload) return { offload: input.offload };
  if (!input.files || isBig(input.scan)) return null;
  return { lines: input.files.map((f) => ({ path: f.path, size: f.size })) };
}

export function usePlanPreview(input: PreviewInput) {
  const manifest = manifestOf(input);
  const key = [input.scan?.scanId, input.offload ?? null, input.values];
  return useQuery<PlanPreview>({
    queryKey: [...keys.planPreview, input.project, ...key],
    queryFn: () => api.projects.previewPlan(input.project, { ...manifest, ...input.values }),
    enabled: input.enabled && manifest !== null,
    placeholderData: keepPreviousData,
    retry: false,
  });
}

/** Every file of an offload that still waits for a copy job, as files or whole folders. */
export const useWaitingPaths = (project: string, offload: Offload | undefined) =>
  useQuery({
    queryKey: [...keys.planPreview, project, "waiting", offload?.uuid],
    queryFn: async () => {
      const none = { tags: {}, copy_rows: [], exclude: [], workflows: [] };
      const plan = await api.projects.previewPlan(project, { offload: offload?.uuid, ...none });
      return new Set(plan.waiting.flatMap((w) => w.paths));
    },
    enabled: offload !== undefined,
    retry: false,
  });

/** The preview's refusal as something to act on. */
export const previewProblem = (err: unknown): string =>
  err instanceof ApiError ? refusalMessage(err, "Checking the plan") : errorMessage(err);
