import { useState, type ReactNode } from "react";
import type { FileTag } from "@/api/types";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { itemKeys, tagPaths } from "./fileTree";
import { PathsPick } from "./PathsPick";
import { KEEP_OPTIONS, keyOptions, Pick, uuidOptions } from "./Pick";
import { dayName } from "./setup";
import { applyTag, clearTags, effectiveTag } from "./tagging";
import type { Wizard } from "./useWizard";

// Changes the ticked files and folders. The boxes start with what applies now, and only what is
// changed here is saved.

interface TagPanelProps {
  w: Wizard;
  selected: ReadonlySet<string>;
  /** Called once the selection is dealt with. */
  onDone: () => void;
}

/** What applies to a path now: the user's tags over what the server worked out. */
function currentTag({ lookup, form }: Wizard, path: string): FileTag[] {
  const own = effectiveTag(form.tags, path);
  const kinds = lookup(path);
  if (kinds.length === 0) return [own];
  return kinds.map((kind) => ({
    asset_type: kind.asset_type ?? undefined,
    path_templates: kind.path_templates,
    ...own,
  }));
}

const SEVERAL = "Several";

/** The details all of these share, and which ones differ. */
function common(tags: FileTag[]): { now: FileTag; differs: (key: keyof FileTag) => boolean } {
  const text = (tag: FileTag, key: keyof FileTag) => JSON.stringify(tag[key] || null);
  const differs = (key: keyof FileTag) => tags.some((tag) => text(tag, key) !== text(tags[0], key));
  const same = Object.entries(tags[0] ?? {}).filter(([key]) => !differs(key as keyof FileTag));
  return { now: Object.fromEntries(same), differs };
}

function Labelled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span className="text-xs font-medium text-muted">{label}</span>
      {children}
    </div>
  );
}

interface FieldsProps {
  w: Wizard;
  tag: FileTag;
  empty: (key: keyof FileTag, otherwise: string) => string;
  set: (tag: FileTag) => void;
}

function MoreFields({ w, tag, empty, set }: FieldsProps) {
  const { setup } = w;
  return (
    <div className="mt-2 grid grid-cols-4 gap-3">
      <Labelled label="Folders">
        <Pick
          label="Folders to keep"
          empty={empty("keep", "As set for the asset type")}
          value={tag.keep}
          options={KEEP_OPTIONS}
          onChange={(v) => set({ keep: v as FileTag["keep"] })}
        />
      </Labelled>
      <Labelled label="Shoot day">
        <Pick
          label="Shoot day of these files"
          empty={empty("shoot_day_uuid", "Same as the roll")}
          value={tag.shoot_day_uuid}
          options={uuidOptions(setup.days, dayName)}
          onChange={(v) => set({ shoot_day_uuid: v })}
        />
      </Labelled>
      <Labelled label="Camera">
        <Pick
          label="Camera of these files"
          empty={empty("camera_uuid", "Same as the roll")}
          value={tag.camera_uuid}
          options={uuidOptions(setup.cameras, (c) => c.label)}
          onChange={(v) => set({ camera_uuid: v })}
        />
      </Labelled>
      <Field label="Roll">
        <Input
          className="h-7 text-xs"
          placeholder={empty("roll", "Same as the roll above")}
          value={tag.roll ?? ""}
          onChange={(e) => set({ roll: e.target.value })}
        />
      </Field>
    </div>
  );
}

function TagFields(props: FieldsProps) {
  const { w, tag, empty, set } = props;
  const { setup } = w;
  return (
    <>
      <div className="grid grid-cols-3 gap-3">
        <Labelled label="Asset type">
          <Pick
            label="Asset type"
            empty={empty("asset_type", "Automatic")}
            value={tag.asset_type}
            options={keyOptions(setup.types)}
            onChange={(v) => set({ asset_type: v })}
          />
        </Labelled>
        <Labelled label="Path">
          <PathsPick
            label="Path"
            empty={empty("path_templates", "As set for the asset type")}
            value={tag.path_templates ?? []}
            paths={setup.paths}
            onChange={(v) => set({ path_templates: v })}
          />
        </Labelled>
        {setup.usesLanguage && (
          <Field label="Language">
            <Input
              className="h-7 text-xs"
              placeholder={empty("lang", "e.g. EN")}
              value={tag.lang ?? ""}
              onChange={(e) => set({ lang: e.target.value })}
            />
          </Field>
        )}
      </div>
      <details>
        <summary className="cursor-pointer text-xs text-muted hover:text-fg">More options</summary>
        <MoreFields {...props} />
      </details>
    </>
  );
}

function ChangeForm({ w, paths, onDone }: { w: Wizard; paths: string[]; onDone: () => void }) {
  const [edits, setEdits] = useState<FileTag>({});
  const { now, differs } = common(paths.flatMap((path) => currentTag(w, path)));
  const save = () => {
    const trimmed = Object.entries(edits).map(([k, v]) => [
      k,
      typeof v === "string" ? v.trim() : v,
    ]);
    w.set({ tags: applyTag(w.form.tags, paths, Object.fromEntries(trimmed)) });
    onDone();
  };
  return (
    <div className="flex flex-col gap-3 border-t border-line pt-2.5">
      <TagFields
        w={w}
        tag={{ ...now, ...edits }}
        empty={(key, otherwise) => (differs(key) && !(key in edits) ? SEVERAL : otherwise)}
        set={(tag) => setEdits((prev) => ({ ...prev, ...tag }))}
      />
      <div>
        <Button
          size="sm"
          variant="primary"
          disabled={Object.keys(edits).length === 0}
          onClick={save}
        >
          Save changes
        </Button>
      </div>
    </div>
  );
}

export function TagPanel({ w, selected, onDone }: TagPanelProps) {
  const [changing, setChanging] = useState(false);
  const { form, items } = w;
  const paths = tagPaths(selected, items);
  const keys = itemKeys(selected, items);
  const change = (next: Parameters<Wizard["set"]>[0]) => {
    w.set(next);
    onDone();
  };
  const skip = (on: boolean) => {
    const skipped = new Set(form.skipped);
    for (const key of keys) {
      if (on) skipped.add(key);
      else skipped.delete(key);
    }
    change({ skipped });
  };
  return (
    <div className="flex flex-col gap-2.5 rounded-md border border-line bg-raised/40 p-2.5">
      <div className="flex items-center gap-1.5">
        <Button size="sm" aria-expanded={changing} onClick={() => setChanging(!changing)}>
          Change selected files
        </Button>
        {keys.some((key) => !form.skipped.has(key)) && (
          <Button size="sm" variant="ghost" onClick={() => skip(true)}>
            Skip
          </Button>
        )}
        {keys.some((key) => form.skipped.has(key)) && (
          <Button size="sm" variant="ghost" onClick={() => skip(false)}>
            Don't skip
          </Button>
        )}
        {paths.some((path) => form.tags[path]) && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => change({ tags: clearTags(form.tags, paths) })}
          >
            Undo my changes
          </Button>
        )}
      </div>
      {changing && <ChangeForm w={w} paths={paths} onDone={onDone} />}
    </div>
  );
}
