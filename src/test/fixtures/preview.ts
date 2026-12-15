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

/** The profiles the project offers the launcher ("Send to…"); `graded` needs a shoot day. */
export const launcherProfiles = [
  { key: "ocf", label: "Originals", folder_template: "Footage/D01/{camera}/{roll}" },
  { key: "graded", label: "Graded stills", folder_template: "05_GRADE/{session}/{roll}" },
  { key: "proxy", label: "Proxies", folder_template: "02_PROXIES/{roll}" },
].map((p) => ({ ...p, uuid: `pp-${p.key}`, asset_type_key: p.key, app: "launcher" as const }));

const OVERRIDE_TARGETS: Record<string, (req: PlanPreviewRequest) => string | null> = {
  graded: (req) => (req.shoot_day_uuid ? "05_GRADE/03/A003" : null),
  proxy: () => "02_PROXIES/A003",
  ocf: () => "Footage/D01/A/A003",
};

/** The clip (or file) an override path governs: every file of the clip holding a covered file. */
function governed(path: string) {
  const hit = (f: ManifestFile) => f.path === path || f.path.startsWith(`${path}/`);
  const clips = new Set(manifestFiles.filter((f) => f.clip && hit(f)).map((f) => f.clip));
  return manifestFiles.filter((f) => hit(f) || (f.clip !== undefined && clips.has(f.clip)));
}

function overridesOf(req: PlanPreviewRequest, excluded: (f: ManifestFile) => boolean) {
  if (req.layout === "as_is") return [];
  return Object.entries(req.profile_overrides ?? {}).flatMap(([path, key]) => {
    const files = governed(path).filter((f) => !excluded(f));
    if (files.length === 0) return [];
    const clipNames = new Set(files.map((f) => f.clip ?? f.path));
    return [
      {
        path,
        profile: key,
        target_folder: OVERRIDE_TARGETS[key]?.(req) ?? null,
        clip_count: clipNames.size,
        file_count: files.length,
        bytes: files.reduce((n, f) => n + f.size, 0),
      },
    ];
  });
}

function folder(action: PlanFolder["action"], target: string | null, files: ManifestFile[]) {
  const bytes = files.reduce((n, f) => n + f.size, 0);
  const type = action === "copy" ? "ocf" : "junk";
  return {
    action,
    asset_type: type,
    profile: null,
    source: "default" as const,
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
  const overrides = overridesOf(req, excluded);
  const overridden = new Set(overrides.flatMap((o) => governed(o.path).map((f) => f.path)));
  const needsDay = overrides.some((o) => o.profile === "graded") && !req.shoot_day_uuid;
  const dayMissing = needsDay
    ? [
        {
          name: "session",
          label: "Shoot day / session",
          source: "shoot_day" as const,
          profiles: ["graded"],
          field: null,
          options: [],
        },
      ]
    : [];
  const missing = [
    ...(!asIs && !req.camera_uuid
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
      : []),
    ...dayMissing,
  ];
  const target = asIs ? (req.as_is_folder ?? "") : missing.length ? null : "Footage/D01/A/A003";
  return {
    layout: asIs ? "as_is" : "rules",
    roll_name: req.roll_name ?? null,
    card_format: "red",
    clip_count: 4,
    file_count: manifestFiles.length,
    bytes: 1000,
    files_by_plan_state: { planned: planned.length, not_planned: skipped.length },
    folders: [
      folder(
        "copy",
        target,
        planned.filter((f) => !overridden.has(f.path)),
      ),
      ...overrides.map((o) => ({
        ...folder(
          "copy",
          o.target_folder,
          planned.filter((f) => governed(o.path).includes(f)),
        ),
        profile: o.profile,
        source: "override" as const,
      })),
      folder("skip", null, skipped),
    ],
    overrides,
    missing_variables: missing,
    conflicts: [],
    ready: missing.length === 0,
  };
}
