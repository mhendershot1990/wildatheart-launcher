import { useMemo } from "react";
import {
  useAssetTypes,
  useCameras,
  usePathTemplates,
  useProject,
  useShootDays,
  useWorkflows,
} from "@/api/queries";
import type { AssetType, Camera, PathTemplate, ShootDay, Uuid, Workflow } from "@/api/types";

// What the project offers the wizard: tags, paths, workflows, cameras and days.

export interface Setup {
  types: AssetType[];
  /** Paths an offload can use: `copy` paths inside the project folder. */
  paths: PathTemplate[];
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

export function useSetup(projectId: string): Setup {
  const project = useProject(projectId).data;
  const types = useAssetTypes().data;
  const templates = usePathTemplates(projectId, "copy").data;
  const workflows = useWorkflows(projectId).data;
  const cameras = useCameras(projectId).data;
  const days = useShootDays(projectId).data;
  return useMemo(() => {
    const paths = (templates ?? []).filter(
      (p) =>
        p.storage_root_key === project?.storage_root_key && p.folder.startsWith("{project_path}"),
    );
    const copying = (workflows ?? []).filter((w) => w.kind === "ingest" || w.kind === "full");
    return {
      types: types ?? [],
      paths,
      workflows: copying,
      cameras: cameras ?? [],
      days: days ?? [],
      typeLabel: (key) => types?.find((t) => t.key === key)?.label ?? key,
      pathLabel: (key) => templates?.find((p) => p.key === key)?.label ?? key,
      workflowLabel: (uuid) => copying.find((w) => w.uuid === uuid)?.label ?? uuid,
    };
  }, [project, types, templates, workflows, cameras, days]);
}
