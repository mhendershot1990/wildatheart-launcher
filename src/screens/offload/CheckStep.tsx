import type { PlanFolder } from "@/api/types";
import { useStorageRoots } from "@/api/queries";
import { useThisMac } from "@/api/thisMac";
import { Table, Td, Th } from "@/components/ui/Table";
import { formatBytes } from "@/lib/format";
import { CopyTo } from "./CopyTo";
import { Problems } from "./Problems";
import { HAND } from "./registration";
import { TagLines } from "./TagLines";
import type { Wizard } from "./useWizard";

// The plan before anything is copied: the exact folders everything lands in.

type Job = Wizard["jobs"][number];

const jobOf = (folder: PlanFolder, jobs: Job[]) =>
  jobs.find((j) => j.key === (folder.workflow ?? HAND));

/** Whether a job copies to it: not when all it has is drives with a path of their own. */
function isUsed(folder: PlanFolder, jobs: Job[]): boolean {
  if (folder.action !== "copy") return false;
  if (folder.on_drive) return true;
  const settings = jobOf(folder, jobs)?.settings;
  return !settings || settings.destinations.some((d) => !settings.drivePaths[d]);
}

/** The drives this folder is on, by name. */
function drivesOf(folder: PlanFolder, w: Wizard): string {
  const settings = jobOf(folder, w.jobs)?.settings;
  const drives = settings?.destinations.filter(
    (d) => settings.drivePaths[d] === folder.path_template,
  );
  return w.choices
    .filter((c) => drives?.includes(c.key))
    .map((c) => c.volumePath)
    .join(" + ");
}

/** This Mac's folder for each location, by the location's name. */
function useLocationFolders(): Map<string, string> {
  const mounts = useThisMac().data?.mounts ?? [];
  const roots = useStorageRoots().data ?? [];
  const label = (key: string) => roots.find((r) => r.key === key)?.label ?? key;
  return new Map(mounts.map((m) => [label(m.storage_root_key), m.mount_path]));
}

function Landings({ folders, w }: { folders: PlanFolder[]; w: Wizard }) {
  const { setup } = w;
  const at = useLocationFolders();
  const place = (f: PlanFolder) =>
    f.on_drive ? drivesOf(f, w) : (at.get(f.location ?? "") ?? f.location);
  return (
    <div className="max-h-80 overflow-auto rounded-md border border-line">
      <Table>
        <thead>
          <tr>
            <Th>Asset type</Th>
            <Th>Lands in</Th>
            <Th className="text-right">Files</Th>
            <Th className="text-right">Size</Th>
          </tr>
        </thead>
        <tbody>
          {folders.map((f) => (
            <tr
              key={[
                f.asset_type,
                f.source,
                f.path_template,
                f.workflow,
                f.location,
                f.target_folder,
              ].join("|")}
            >
              <Td>{f.asset_type ? setup.typeLabel(f.asset_type) : "No asset type"}</Td>
              <Td className="font-mono text-xs break-all">
                {f.target_folder === null
                  ? "Not settled yet"
                  : [place(f), f.target_folder].filter(Boolean).join("/")}
              </Td>
              <Td className="text-right tabular-nums text-muted">
                {f.file_count.toLocaleString("en-US")}
              </Td>
              <Td className="text-right tabular-nums text-muted">{formatBytes(f.bytes)}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </div>
  );
}

const followsLocations = ({ settings: s }: Job) =>
  s.destinations.some((d) => d.startsWith("/") && !s.drivePaths[d]);

/** What isn't copied, if anything. */
function LeftOut({ w }: { w: Wizard }) {
  const by = w.preview?.files_by_plan_state ?? {};
  const files = (n: number) => n.toLocaleString("en-US");
  const waiting = by.waiting ?? 0;
  const rest = [
    by.not_planned && `${files(by.not_planned)} skipped`,
    by.in_place && `${files(by.in_place)} left in place`,
  ].filter(Boolean);
  return (
    <>
      {waiting > 0 && (
        <p role="note" className="rounded-md bg-warn/10 px-2.5 py-2 text-xs text-warn">
          {files(waiting)} files stay only on the source: they have no asset type or no path yet.
          You can copy them later from Offloads.
        </p>
      )}
      {rest.length > 0 && <p className="text-xs text-muted">Not copied: {rest.join(", ")}.</p>}
    </>
  );
}

export function CheckStep({ w }: { w: Wizard }) {
  const { preview } = w;
  if (!preview) return w.problem ? null : <p className="text-xs text-muted">Building the plan…</p>;
  const folders = preview.folders.filter((f) => isUsed(f, w.jobs));
  const planned = preview.files_by_plan_state.planned ?? 0;
  return (
    <div className="flex flex-col gap-4">
      <p className="text-[13px]">
        <b>{planned.toLocaleString("en-US")} files to copy.</b> This is exactly where they land:
      </p>
      {folders.length > 0 && <Landings folders={folders} w={w} />}
      {w.jobs.some(followsLocations) && (
        <p className="text-[11px] text-faint">
          A drive gets these folders too, in one folder per location.
        </p>
      )}
      <LeftOut w={w} />
      {w.big && <TagLines w={w} />}
      <CopyTo w={w} />
      <Problems w={w} />
      <p className="text-[11px] text-faint">
        This project needs {w.project?.required_copies} verified copies before a card is safe to
        format.
      </p>
    </div>
  );
}
