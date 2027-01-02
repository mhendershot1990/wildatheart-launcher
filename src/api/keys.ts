import type { PathPreview } from "./copyChoices";
import type { ServerCopy } from "../../shared/copies";

export const keys = {
  version: ["app-version"] as const,
  health: ["health"] as const,
  settings: ["settings"] as const,
  storageRoots: ["storage-roots"] as const,
  thisMac: ["this-mac"] as const,
  connectedFolders: (folders: string[]) => ["connected-folders", folders] as const,
  copydStatus: ["copyd", "status"] as const,
  copies: ["copyd", "copies"] as const,
  copyResult: (jobId: string, state: string) => ["copyd", "copies", jobId, state] as const,
  allChoices: ["choices"] as const,
  choices: (home?: string) => ["choices", home] as const,
  pathPreview: (ask: PathPreview) => ["path-preview", ask] as const,
  copyTargets: ["copy-target"] as const,
  sourceFolders: (source: string) => ["source-folders", source] as const,
  copyTarget: (row: number, ask: ServerCopy | null) => ["copy-target", row, ask] as const,
  registration: (jobId: string) => ["copy-registration", jobId] as const,
  proxySetup: ["proxy-setup"] as const,
  proxyState: (jobId: string) => ["proxy-state", jobId] as const,
};
