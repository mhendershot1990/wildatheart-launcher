import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { PathsPick } from "./PathsPick";
import { KEEP_OPTIONS, keyOptions, Pick } from "./Pick";
import { tagLines, type TagLine } from "./planFiles";
import type { Setup } from "./setup";
import { applyTag, placeOf, setPlace, type Place } from "./tagging";
import type { Wizard } from "./useWizard";

// What goes where: one line per tag, for the whole offload. A path set on the files themselves
// wins, and a path picked here wins over a workflow's.

const IN_PLACE = " in_place"; // no path has a space in its key

const plural = (n: number) => `${n.toLocaleString("en-US")} file${n === 1 ? "" : "s"}`;

function PlacePick({ w, assetType, empty }: { w: Wizard; assetType: string; empty: string }) {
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
    <div className="grid grid-cols-2 gap-2">
      <PathsPick
        label={`Path for ${label}`}
        empty={empty}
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

/** Tags everything that has no tag yet. */
function TagPick({ w }: { w: Wizard }) {
  const { preview, form, set, setup } = w;
  const none = preview?.waiting.filter((part) => part.asset_type === null) ?? [];
  const paths = [...(preview?.untagged ?? []), ...none.flatMap((part) => part.paths)];
  return (
    <Pick
      label="Asset type for these files"
      empty="Not copied: choose an asset type…"
      value=""
      options={keyOptions(setup.types)}
      onChange={(asset_type) =>
        asset_type && set({ tags: applyTag(form.tags, paths, { asset_type }) })
      }
    />
  );
}

function whereTo(line: TagLine, setup: Setup): string {
  const paths = line.paths.map(setup.pathLabel).join(" + ");
  return [
    paths,
    line.inPlace > 0 && (paths ? `${plural(line.inPlace)} left in place` : "Left in place"),
    line.waiting > 0 && `${plural(line.waiting)} not copied`,
  ]
    .filter(Boolean)
    .join(" · ");
}

function Line({ name, files, children }: { name: string; files: number; children: ReactNode }) {
  return (
    <li className="grid grid-cols-[1fr_90px_minmax(0,1.6fr)] items-start gap-3 px-3 py-2 text-[13px]">
      <span className="pt-1 leading-5">{name}</span>
      <span className="pt-1 text-xs leading-5 tabular-nums text-muted">{plural(files)}</span>
      <div className="flex min-w-0 flex-col gap-1.5">{children}</div>
    </li>
  );
}

interface PlacedProps {
  name: string;
  where: string;
  open: boolean;
  onToggle: () => void;
}

function Placed({ name, where, open, onToggle }: PlacedProps) {
  return (
    <div className="flex items-center gap-2">
      <span className="min-w-0 flex-1">→ {where}</span>
      <Button
        size="sm"
        variant="ghost"
        aria-label={`Change where ${name} go`}
        aria-expanded={open}
        onClick={onToggle}
      >
        {open ? "Close" : "Change"}
      </Button>
    </div>
  );
}

function TypeLine({ w, line, assetType }: { w: Wizard; line: TagLine; assetType: string }) {
  const [open, setOpen] = useState(false);
  const { setup, preview } = w;
  const name = setup.typeLabel(assetType);
  const placed = line.paths.length > 0 || line.inPlace > 0;
  const needed = preview?.unplaced.some((u) => u.asset_type === assetType);
  return (
    <Line name={name} files={line.files}>
      {placed && (
        <Placed
          name={name}
          where={whereTo(line, setup)}
          open={open}
          onToggle={() => setOpen(!open)}
        />
      )}
      {needed && <p className="text-xs text-warn">Needs a path before it can be copied.</p>}
      {(open || !placed) && (
        <PlacePick
          w={w}
          assetType={assetType}
          empty={placed ? "As set by the workflow" : "Not copied: choose a path…"}
        />
      )}
    </Line>
  );
}

export function TagLines({ w }: { w: Wizard }) {
  const lines = tagLines(w.preview);
  if (lines.length === 0) return null;
  return (
    <section aria-label="What goes where" className="flex flex-col gap-1.5">
      <h3 className="text-xs font-medium text-muted">What goes where</h3>
      <ul className="divide-y divide-line rounded-md border border-line">
        {lines.map((line) =>
          line.assetType === null ? (
            <Line key="" name="No asset type yet" files={line.files}>
              <TagPick w={w} />
            </Line>
          ) : (
            <TypeLine key={line.assetType} w={w} line={line} assetType={line.assetType} />
          ),
        )}
      </ul>
    </section>
  );
}
