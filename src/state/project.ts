import { useParams } from "react-router";
import { projects } from "@/mock/projects";
import type { Project } from "@/types/api";

export function useCurrentProject(): Project | undefined {
  const { projectId } = useParams();
  return projects.find((p) => p.uuid === projectId);
}
