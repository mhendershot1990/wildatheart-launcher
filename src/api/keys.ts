// Query keys. Live events (src/api/live.ts) invalidate by these prefixes.
export const keys = {
  health: ["health"] as const,
  projects: ["projects"] as const,
  projectFields: ["project-fields"] as const,
  folderPreview: ["project-folder-preview"] as const,
  project: (uuid: string) => ["projects", uuid] as const,
  shootDays: (uuid: string) => ["projects", uuid, "shoot-days"] as const,
  cameras: (uuid: string) => ["projects", uuid, "cameras"] as const,
  launcherProfiles: (uuid: string) => ["projects", uuid, "launcher-profiles"] as const,
  rolls: (uuid: string) => ["projects", uuid, "rolls"] as const,
  clips: (uuid: string) => ["projects", uuid, "clips"] as const,
  // Outside "projects" so invalidating a project's queries never touches the progress count.
  clipsLoading: (uuid: string) => ["clips-loading", uuid] as const,
  offloads: (project: string) => ["offloads", project] as const,
  offload: (uuid: string) => ["offload", uuid] as const,
  // Not under "offload": live events refetch those, and a committed plan never changes.
  plan: (offload: string) => ["offload-plan", offload] as const,
  // Prefix of every copy-plan preview (the wizard keys each by its values).
  planPreview: ["plan-preview"] as const,
  issues: (offload: string) => ["offload", offload, "issues"] as const,
  mounts: ["workstation-mounts"] as const,
  copydStatus: ["copyd", "status"] as const,
  copydJobs: ["copyd", "jobs"] as const,
  clip: (uuid: string) => ["clip", uuid] as const,
  // Resolve. Everything a job changes sits under "resolve-jobs", so one live event refetches it.
  presets: ["render-presets"] as const,
  recipes: ["job-recipes"] as const,
  resolveProjects: (project: string) => ["projects", project, "resolve-projects"] as const,
  resolveJobs: (project: string) => ["resolve-jobs", "project", project] as const,
  resolveJobItems: (project: string) => ["resolve-jobs", "project", project, "items"] as const,
  stationJobs: (workstation: string) => ["resolve-jobs", "workstation", workstation] as const,
  workstations: ["admin-workstations"] as const,
  resolveStatus: ["resolve-status"] as const,
  volumes: ["volumes"] as const,
  settings: ["settings"] as const,
};
