import { useMemo } from "react";
import {
  useAssetTypes,
  useCameras,
  usePathTemplates,
  useShootDays,
  useStorageRoots,
  useWorkflows,
} from "@/api/queries";
import type {
  AssetType,
  Camera,
  PathTemplate,
  ShootDay,
  StorageRoot,
  Uuid,
  Workflow,
} from "@/api/types";

// What the project offers the wizard: tags, paths, workflows, cameras and days.

export interface PathOption {
  key: string;
  label: string;
  /** The key of the location it is on. */
  location: string;
}

export interface Setup {
  types: AssetType[];
  /** Paths of type `copy`, named with their location when there are several. */
  paths: PathOption[];
  /** Whether any path uses the language. */
  usesLanguage: boolean;
  /** Workflows that copy. */
  workflows: Workflow[];
  cameras: Camera[];
  days: ShootDay[];
  typeLabel: (key: string) => string;
  pathLabel: (key: string) => string;
  workflowLabel: (uuid: Uuid) => string;
}

export const dayName = (d: ShootDay) =>
  [`Day ${d.day_number}`, d.label, d.date].filter(Boolean).join(" · ");

function pathOptions(templates: PathTemplate[], roots: StorageRoot[]): PathOption[] {
  const several = new Set(templates.map((p) => p.storage_root_key)).size > 1;
  return templates.map(({ key, label, storage_root_key: location }) => {
    const name = roots.find((r) => r.key === location)?.label ?? location;
    return { key, label: several ? `${label} (${name})` : label, location };
  });
}

export function useSetup(projectId: string): Setup {
  const types = useAssetTypes().data;
  const templates = usePathTemplates(projectId, "copy").data;
  const roots = useStorageRoots().data;
  const workflows = useWorkflows(projectId).data;
  const cameras = useCameras(projectId).data;
  const days = useShootDays(projectId).data;
  return useMemo(() => {
    const paths = pathOptions(templates ?? [], roots ?? []);
    const copying = (workflows ?? []).filter((w) => w.kind === "ingest" || w.kind === "full");
    return {
      types: types ?? [],
      paths,
      usesLanguage: (templates ?? []).some((t) =>
        `${t.folder}/${t.file_name ?? ""}`.includes("{lang"),
      ),
      workflows: copying,
      cameras: cameras ?? [],
      days: days ?? [],
      typeLabel: (key) => types?.find((t) => t.key === key)?.label ?? key,
      pathLabel: (key) => paths.find((p) => p.key === key)?.label ?? key,
      workflowLabel: (uuid) => copying.find((w) => w.uuid === uuid)?.label ?? uuid,
    };
  }, [types, templates, roots, workflows, cameras, days]);
}
