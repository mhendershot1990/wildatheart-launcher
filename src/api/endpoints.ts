import { get, patch, post, put, remove, request } from "./client";
import type { Choices, PathPreview, PathSave } from "./copyChoices";
import type { Health, Me, StorageRoot, Workstation, WorkstationMount } from "./types";

// One function per endpoint. Paths are under /api/v1 unless they say v2.

export const system = {
  health: () => get<Health>("/health"),
  me: () => get<Me>("/me"),
  changePassword: (current_password: string, new_password: string) =>
    post("/auth/change-password", { current_password, new_password }),
};

/** This Mac on the server (needs X-WAH-Workstation); it adds itself through the bridge. */
export const thisMac = {
  get: () => get<Workstation>("/workstation"),
  rename: (display_name: string) => patch<Workstation>("/workstation", { display_name }),
  setFolder: (location: string, mount_path: string) =>
    put<WorkstationMount>(`/workstation/mounts/${location}`, { mount_path }),
  clearFolder: (location: string) => remove(`/workstation/mounts/${location}`),
};

export const storageRoots = () => get<StorageRoot[]>("/storage-roots");

export const choices = (home?: string) =>
  request<Choices>({ method: "GET", api: "v2", path: "/choices", query: { home } });

/** Paths people make for a type of thing (dev-docs/17 Path presets). */
export const paths = {
  preview: (body: PathPreview) =>
    request<{ folder: string; shared: boolean }>({
      method: "POST",
      api: "v2",
      path: "/path-preview",
      body,
    }),
  save: (body: PathSave) => request<null>({ method: "PUT", api: "v2", path: "/paths", body }),
  remove: (type: string, name: string) =>
    request<null>({
      method: "DELETE",
      api: "v2",
      path: "/paths",
      query: { type, name },
    }),
};
