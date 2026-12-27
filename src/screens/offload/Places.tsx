import type { PlanFolder } from "@/api/types";
import { Table, Td, Th } from "@/components/ui/Table";
import { PathsPick } from "./PathsPick";
import { KEEP_OPTIONS, Pick } from "./Pick";
import { placeOf, setPlace, type Place } from "./tagging";
import type { Wizard } from "./useWizard";

// Where each kind of file goes, per tag, for the whole offload. Paths set on the files
// themselves win.

const IN_PLACE = " in_place"; // no path has a space in its key

export function PlacePick({ w, assetType }: { w: Wizard; assetType: string }) {
  const { form, set, setup } = w;
  const row = placeOf(form.copyRows, assetType);
  const picked = row?.path_templates ?? [];
  const change = (place: Place | null) =>
    set({ copyRows: setPlace(form.copyRows, assetType, place) });
  const pick = (value: string[]) => {
    if (value.length === 0) return change(null);
    if (value.includes(IN_PLACE)) return change({ in_place: true });
    change({ path_templates: value, keep: row?.keep ?? "all" });
  };
  const label = setup.typeLabel(assetType);
  return (
    <div className="grid min-w-80 grid-cols-2 gap-2">
      <PathsPick
        label={`Path for ${label}`}
        empty="No path picked here"
        value={row?.in_place ? [IN_PLACE] : picked}
        paths={setup.paths}
        extra={[{ value: IN_PLACE, label: "Leave in place (don't copy)" }]}
        onChange={pick}
      />
      {picked.length > 0 && (
        <Pick
          label={`Folders to keep for ${label}`}
          empty="Keep all folders"
          value={row?.keep === "together" ? row.keep : ""}
          options={KEEP_OPTIONS.slice(1)}
          onChange={(v) => change({ path_templates: picked, keep: v === "together" ? v : "all" })}
        />
      )}
    </div>
  );
}

/** Files per tag that aren't skipped, most first. */
function byType(folders: PlanFolder[]): Array<[string, number]> {
  const counts = new Map<string, number>();
  for (const f of folders) {
    if (f.asset_type === null || f.action === "skip") continue;
    counts.set(f.asset_type, (counts.get(f.asset_type) ?? 0) + f.file_count);
  }
  return [...counts].sort((a, b) => b[1] - a[1]);
}

export function Places({ w }: { w: Wizard }) {
  const types = byType(w.preview?.folders ?? []);
  if (types.length === 0) return null;
  return (
    <section className="flex flex-col gap-1.5">
      <h3 className="text-xs font-medium text-muted">Paths by tag</h3>
      <div className="rounded-md border border-line">
        <Table>
          <thead>
            <tr>
              <Th>Tag</Th>
              <Th>Files</Th>
              <Th>Goes to</Th>
            </tr>
          </thead>
          <tbody>
            {types.map(([type, files]) => (
              <tr key={type}>
                <Td>{w.setup.typeLabel(type)}</Td>
                <Td className="tabular-nums text-muted">{files.toLocaleString("en-US")}</Td>
                <Td>
                  <PlacePick w={w} assetType={type} />
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </div>
      <p className="text-[11px] text-faint">
        Paths picked here also win over a picked workflow's paths.
      </p>
    </section>
  );
}
