import { useState } from "react";
import type { FileTag } from "@/api/types";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Field";
import { itemKeys, tagPaths } from "./fileTree";
import { PathsPick } from "./PathsPick";
import { KEEP_OPTIONS, keyOptions, Pick, uuidOptions } from "./Pick";
import { dayName } from "./setup";
import { applyTag, clearTags } from "./tagging";
import type { Wizard } from "./useWizard";

// Tags the selected files and folders. Only the details filled in here change.

interface TagPanelProps {
  w: Wizard;
  selected: ReadonlySet<string>;
  /** Called once the selection is dealt with. */
  onDone: () => void;
}

const filled = (tag: FileTag): FileTag =>
  Object.fromEntries(
    Object.entries(tag)
      .map(([key, value]) => [key, typeof value === "string" ? value.trim() : value])
      .filter(([, value]) => value?.length),
  );

function TagFields({ w, tag, set }: { w: Wizard; tag: FileTag; set: (t: FileTag) => void }) {
  const { setup } = w;
  const text = (label: string, key: "roll" | "lang") => (
    <Input
      aria-label={`Tag ${label.toLowerCase()}`}
      placeholder={label}
      className="h-7 text-xs"
      value={tag[key] ?? ""}
      onChange={(e) => set({ [key]: e.target.value })}
    />
  );
  return (
    <div className="grid grid-cols-4 gap-2">
      <Pick
        label="Tag"
        empty="Tag…"
        value={tag.asset_type}
        options={keyOptions(setup.types)}
        onChange={(v) => set({ asset_type: v })}
      />
      <PathsPick
        label="Tag path"
        empty="Path…"
        value={tag.path_templates ?? []}
        paths={setup.paths}
        onChange={(v) => set({ path_templates: v })}
      />
      <Pick
        label="Tag folders to keep"
        empty="Folders to keep…"
        value={tag.keep}
        options={KEEP_OPTIONS}
        onChange={(v) => set({ keep: (v || undefined) as FileTag["keep"] })}
      />
      <Pick
        label="Tag shoot day"
        empty="Shoot day…"
        value={tag.shoot_day_uuid}
        options={uuidOptions(setup.days, dayName)}
        onChange={(v) => set({ shoot_day_uuid: v })}
      />
      <Pick
        label="Tag camera"
        empty="Camera…"
        value={tag.camera_uuid}
        options={uuidOptions(setup.cameras, (c) => c.label)}
        onChange={(v) => set({ camera_uuid: v })}
      />
      {text("Roll", "roll")}
      {text("Language", "lang")}
    </div>
  );
}

export function TagPanel({ w, selected, onDone }: TagPanelProps) {
  const [tag, setTag] = useState<FileTag>({});
  const { form, items } = w;
  const details = filled(tag);
  const change = (next: Parameters<Wizard["set"]>[0]) => {
    w.set(next);
    onDone();
  };
  const paths = () => tagPaths(selected, items);
  const skip = (on: boolean) => {
    const skipped = new Set(form.skipped);
    for (const key of itemKeys(selected, items)) {
      if (on) skipped.add(key);
      else skipped.delete(key);
    }
    change({ skipped });
  };
  const none = selected.size === 0;
  const button = (label: string, onClick: () => void) => (
    <Button size="sm" variant="ghost" disabled={none} onClick={onClick}>
      {label}
    </Button>
  );
  return (
    <div className="flex flex-col gap-2 rounded-md border border-line bg-raised/40 p-2.5">
      <TagFields w={w} tag={tag} set={(t) => setTag((prev) => ({ ...prev, ...t }))} />
      <div className="flex items-center gap-1.5">
        <Button
          size="sm"
          variant="primary"
          disabled={none || Object.keys(details).length === 0}
          onClick={() => change({ tags: applyTag(form.tags, paths(), details) })}
        >
          Tag selection
        </Button>
        {button("Clear tags", () => change({ tags: clearTags(form.tags, paths()) }))}
        {button("Skip", () => skip(true))}
        {button("Copy again", () => skip(false))}
        <span className="ml-auto text-[11px] text-faint">
          A folder's tag covers everything in it. A tag on a file or subfolder wins.
        </span>
      </div>
    </div>
  );
}
