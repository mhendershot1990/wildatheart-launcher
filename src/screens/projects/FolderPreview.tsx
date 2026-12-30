import { useEffect, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ApiError, errorMessage } from "@/api/client";
import * as api from "@/api/endpoints";
import { keys } from "@/api/keys";
import type { ProjectField, ProjectFolderPreview, ProjectFolderPreviewRequest } from "@/api/types";

// The folder and code a project gets, under the New project form, from the server's
// POST /projects/folder-preview, so a wrong Program is caught before anything is created.
// Edit project passes the project's `current` folder: then it says "Folder moves to …" or
// "Folder stays at …" (the server reports its own folder as taken, which isn't a conflict).

const WAIT_MS = 300;

/** `value`, once it has stopped changing for a moment (so typing doesn't send every key). */
function useSettled<T>(value: T): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), WAIT_MS);
    return () => clearTimeout(timer);
  }, [value]);
  return settled;
}

/** "Program, Publish date" for missing template names ("program", "publish_date.year"). The code
 *  fills itself in, so a missing one means the answers and name it is made from. */
function missingLabels(
  missing: string[],
  fields: ProjectField[],
  request: ProjectFolderPreviewRequest,
): string {
  const forCode = fields
    .filter((f) => f.required && request.fields[f.key] === undefined)
    .map((f) => f.label);
  if (!request.name) forCode.push("Project name");
  const label = (name: string) => {
    const key = name.split(".")[0];
    if (key === "project_code") return forCode.length ? forCode : "Project code";
    if (key === "title") return "Project name";
    return fields.find((f) => f.key === key)?.label ?? key;
  };
  return [...new Set(missing.flatMap(label))].join(", ");
}

/** Why the preview failed, in words; an older server has no folder-preview endpoint (404). */
function failureText(err: unknown): string {
  if (err instanceof ApiError && err.status === 404) {
    return "This server doesn't have the folder preview yet. Update the server to see where the project will be filed.";
  }
  return `Couldn't work out the folder: ${errorMessage(err)}`;
}

function Notes({
  preview,
  error,
  ownFolder,
}: {
  preview?: ProjectFolderPreview;
  error: unknown;
  ownFolder: boolean;
}) {
  return (
    <>
      {preview?.problem && <div className="mt-1 text-err">{preview.problem}</div>}
      {preview?.taken && !ownFolder && (
        <div className="mt-1 text-err">Another project already uses this folder.</div>
      )}
      {error != null && <div className="mt-1 text-err">{failureText(error)}</div>}
    </>
  );
}

interface FolderProps {
  preview?: ProjectFolderPreview;
  fields: ProjectField[];
  request: ProjectFolderPreviewRequest;
}

function Folder({ preview, fields, request }: FolderProps) {
  if (preview?.root_path) {
    return (
      <div className="mt-1 break-all font-mono text-fg" aria-label="Project folder">
        <span className="text-faint">{preview.storage_root_label} / </span>
        {preview.root_path}
      </div>
    );
  }
  const missing = preview?.missing ?? [];
  return (
    <div className="mt-1 text-faint">
      {missing.length
        ? `Fill in ${missingLabels(missing, fields, request)} to see the folder.`
        : "…"}
    </div>
  );
}

function heading(preview: ProjectFolderPreview | undefined, current: string | undefined) {
  if (current === undefined) return "This project will be filed in";
  return preview?.root_path === current ? "Folder stays at" : "Folder moves to";
}

/** The server's answer for these values, asked again once they stop changing. */
export function useFolderPreview(request: ProjectFolderPreviewRequest) {
  const now = JSON.stringify(request);
  const settled = useSettled(now);
  const query = useQuery({
    queryKey: [...keys.folderPreview, settled],
    queryFn: () => api.projects.folderPreview(JSON.parse(settled) as ProjectFolderPreviewRequest),
    placeholderData: keepPreviousData,
    retry: false,
  });
  const checking = settled !== now || query.isPending || query.isPlaceholderData;
  return { data: query.data, error: query.error, checking };
}

export function FolderPreview({
  request,
  preview,
  fields,
  current,
}: {
  request: ProjectFolderPreviewRequest;
  preview: ReturnType<typeof useFolderPreview>;
  fields: ProjectField[];
  /** The project's folder now, when editing an existing project. */
  current?: string;
}) {
  const { data, error } = preview;
  return (
    <div className="rounded-md border border-line bg-bg px-3 py-2 text-xs">
      <div className="text-faint">{heading(data, current)}</div>
      <Folder preview={data} fields={fields} request={request} />
      {request.code && (
        <div className="mt-1 text-faint">
          Project code <span className="font-mono text-fg">{request.code}</span>
        </div>
      )}
      <Notes
        preview={data}
        error={error}
        ownFolder={current !== undefined && data?.root_path === current}
      />
    </div>
  );
}
