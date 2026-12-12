import type { PlanFolder, PlanPreview, PlanPreviewRequest } from "@/api/types";
import type { ManifestFile } from "../../../shared/copyd";

// The scanned card behind the wizard tests (the same files as `planLines`) and a fake of
// POST /projects/{uuid}/copy-rules/preview: a camera card needs a camera; system files and
// deselected clips aren't copied.

const clip = (i: number) => `A003_C00${i}_1201XQ`;

export const manifestFiles: ManifestFile[] = [
  ...[1, 2, 3, 4].flatMap((i) =>
    ["R3D", "RMD"].map((ext): ManifestFile => ({
      path: `A003/${clip(i)}.RDC/${clip(i)}_001.${ext}`,
      size: 100,
      kind: ext === "R3D" ? "video" : "sidecar",
      clip: clip(i),
    })),
  ),
  { path: "._DS_Store", size: 4, kind: "other" },
  { path: "System/index.db", size: 96, kind: "other" },
];

const SYSTEM = (path: string) => path.startsWith("._") || path.startsWith("System/");

function excludedBy(req: PlanPreviewRequest) {
  const out = req.exclude ?? [];
  const hit = (path: string) => out.some((e) => path === e || path.startsWith(`${e}/`));
  // A clip with any excluded file is excluded whole.
  const clips = new Set(manifestFiles.filter((f) => f.clip && hit(f.path)).map((f) => f.clip));
  return (f: ManifestFile) => hit(f.path) || (f.clip !== undefined && clips.has(f.clip));
}

function folder(action: PlanFolder["action"], target: string | null, files: ManifestFile[]) {
  const bytes = files.reduce((n, f) => n + f.size, 0);
  const type = action === "copy" ? "ocf" : "junk";
  return {
    action,
    asset_type: type,
    profile: null,
    target_folder: target,
    file_count: files.length,
    bytes,
  };
}

export function previewFor(req: PlanPreviewRequest): PlanPreview {
  const asIs = req.layout === "as_is";
  const excluded = excludedBy(req);
  const planned = manifestFiles.filter((f) => !SYSTEM(f.path) && !excluded(f));
  const skipped = manifestFiles.filter((f) => !planned.includes(f));
  const missing =
    !asIs && !req.camera_uuid
      ? [
          {
            name: "camera",
            label: "Camera",
            source: "camera" as const,
            profiles: ["ocf"],
            field: null,
            options: [],
          },
        ]
      : [];
  const target = asIs ? (req.as_is_folder ?? "") : missing.length ? null : "Footage/D01/A/A003";
  return {
    layout: asIs ? "as_is" : "rules",
    roll_name: req.roll_name ?? null,
    card_format: "red",
    clip_count: 4,
    file_count: manifestFiles.length,
    bytes: 1000,
    files_by_plan_state: { planned: planned.length, not_planned: skipped.length },
    folders: [folder("copy", target, planned), folder("skip", null, skipped)],
    missing_variables: missing,
    conflicts: [],
    ready: missing.length === 0,
  };
}
