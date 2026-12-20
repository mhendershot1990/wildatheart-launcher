import { useEffect, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ApiError, errorMessage } from "@/api/client";
import * as api from "@/api/endpoints";
import { keys } from "@/api/keys";
import type { ProjectField, ProjectFolderPreview, ProjectFolderPreviewRequest } from "@/api/types";

// "This project will be filed in …" under the New project form, from the server's
// POST /projects/folder-preview, so a wrong Program is caught before anything is created.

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

/** "Program, Publish date" for missing template names ("program", "publish_date.year"). */
function missingLabels(missing: string[], fields: ProjectField[]): string {
  const label = (name: string) => {
    const key = name.split(".")[0];
    if (key === "project_code") return "Project code";
    if (key === "title") return "Project name";
    return fields.find((f) => f.key === key)?.label ?? key;
  };
  return [...new Set(missing.map(label))].join(", ");
}

/** Why the preview failed, in words; an older server has no folder-preview endpoint (404). */
function failureText(err: unknown): string {
  if (err instanceof ApiError && err.status === 404) {
    return "This server doesn't have the folder preview yet. Update the server to see where the project will be filed.";
  }
  return `Couldn't work out the folder: ${errorMessage(err)}`;
}

function Notes({ preview, error }: { preview?: ProjectFolderPreview; error: unknown }) {
  return (
    <>
      {preview?.problem && <div className="mt-1 text-err">{preview.problem}</div>}
      {preview?.taken && (
        <div className="mt-1 text-err">Another project already uses this folder.</div>
      )}
      {error != null && <div className="mt-1 text-err">{failureText(error)}</div>}
    </>
  );
}

function Folder({ preview, fields }: { preview?: ProjectFolderPreview; fields: ProjectField[] }) {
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
      {missing.length ? `Fill in ${missingLabels(missing, fields)} to see the folder.` : "…"}
    </div>
  );
}

export function FolderPreview({
  request,
  fields,
}: {
  request: ProjectFolderPreviewRequest;
  fields: ProjectField[];
}) {
  const settled = useSettled(JSON.stringify(request));
  const query = useQuery({
    queryKey: [...keys.folderPreview, settled],
    queryFn: () => api.projects.folderPreview(JSON.parse(settled) as ProjectFolderPreviewRequest),
    placeholderData: keepPreviousData,
    retry: false,
  });
  return (
    <div className="col-span-2 rounded-md border border-line bg-panel px-3 py-2 text-xs">
      <div className="text-faint">This project will be filed in</div>
      <Folder preview={query.data} fields={fields} />
      <Notes preview={query.data} error={query.error} />
    </div>
  );
}
