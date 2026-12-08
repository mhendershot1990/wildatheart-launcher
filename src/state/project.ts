import { useParams } from "react-router";

/** The project uuid from the /p/:projectId route. Screens under that route always have one. */
export function useProjectId(): string {
  const { projectId } = useParams();
  return projectId ?? "";
}
