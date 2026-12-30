import { useState } from "react";
import { FolderPlus } from "lucide-react";
import { bridge } from "@/api/client";
import type { ExtraChecksum, VerifyMode } from "@/api/types";
import { Button } from "@/components/ui/Button";
import { Field, Select } from "@/components/ui/Field";
import { formatBytes } from "@/lib/format";
import { jobLocations, LOCATIONS_KEY, type DestinationChoice } from "./destinations";
import { keyOptions, Pick } from "./Pick";
import { HAND, type JobSettings } from "./registration";
import { ResolveFields } from "./ResolveFields";
import type { PathOption } from "./setup";
import { jobBlock } from "./stepFlow";
import type { Wizard } from "./useWizard";

// Where everything is copied to and how it is checked: one line per copy job, with its settings
// behind "Change".

type Job = Wizard["jobs"][number];

export const VERIFY: Array<{ value: VerifyMode; label: string; summary: string; hint: string }> = [
  { value: "none", label: "None", summary: "Not verified", hint: "Only file sizes are compared." },
  {
    value: "verified",
    label: "Verified",
    summary: "Verified",
    hint: "Every copy is read back and checked.",
  },
  {
    value: "verified_with_source",
    label: "Verified with source",
    summary: "Verified with source",
    hint: "Every copy is read back and checked, and the source is read a second time.",
  },
];

const CHECKSUMS: Array<{ value: ExtraChecksum; label: string }> = [
  { value: "xxh3_64", label: "XXH3" },
  { value: "md5", label: "MD5" },
  { value: "sha1", label: "SHA-1" },
  { value: "sha256", label: "SHA-256" },
  { value: "c4", label: "C4" },
];

const toggled = <T,>(list: T[], value: T) =>
  list.includes(value) ? list.filter((v) => v !== value) : [...list, value];

interface ChoiceProps {
  choice: DestinationChoice;
  name: string;
  /** Where it is on this Mac. */
  detail?: string;
  checked: boolean;
  onToggle: () => void;
}

function ChoiceRow(props: ChoiceProps) {
  const { choice } = props;
  return (
    <label className="flex items-start gap-3 rounded-md border border-line px-3 py-2">
      <input
        type="checkbox"
        className="mt-0.5 accent-accent"
        checked={props.checked}
        onChange={props.onToggle}
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 text-[13px] font-medium">
          {props.name}
          <span className="text-[11px] font-normal text-faint">
            {choice.kind === "locations" ? "Where the paths above say" : "Drive"}
            {choice.freeBytes !== undefined && ` · ${formatBytes(choice.freeBytes)} free`}
          </span>
        </div>
        {props.detail && (
          <div className="truncate font-mono text-[11px] text-muted">{props.detail}</div>
        )}
      </div>
    </label>
  );
}

type Change = (next: Partial<JobSettings>) => void;

/** A drive gets one folder per location, unless it has a path of its own. */
function DrivePath(props: {
  choice: DestinationChoice;
  settings: JobSettings;
  paths: PathOption[];
  change: Change;
}) {
  const { choice, settings, paths, change } = props;
  return (
    <div className="flex w-80 flex-col gap-1.5">
      <span className="text-xs font-medium text-muted">Path on {choice.label}</span>
      <Pick
        label={`Path on ${choice.label}`}
        empty="A folder per location"
        value={settings.drivePaths[choice.key]}
        options={keyOptions(paths)}
        onChange={(v) => change({ drivePaths: { ...settings.drivePaths, [choice.key]: v } })}
      />
    </div>
  );
}

function Verification({ settings, change }: { settings: JobSettings; change: Change }) {
  return (
    <Field label="Verification" hint={VERIFY.find((v) => v.value === settings.verify)?.hint}>
      <Select
        className="max-w-80"
        value={settings.verify}
        onChange={(e) => change({ verify: e.target.value as VerifyMode })}
      >
        {VERIFY.map((v) => (
          <option key={v.value} value={v.value}>
            {v.label}
          </option>
        ))}
      </Select>
    </Field>
  );
}

function Checksums({ settings, change }: { settings: JobSettings; change: Change }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-medium text-muted">
        Extra checksums (xxHash is always made)
      </span>
      <div className="flex flex-wrap gap-x-3 gap-y-1.5">
        {CHECKSUMS.map((c) => (
          <label key={c.value} className="flex items-center gap-1.5 text-xs">
            <input
              type="checkbox"
              className="accent-accent"
              checked={settings.checksums.includes(c.value)}
              onChange={() => change({ checksums: toggled(settings.checksums, c.value) })}
            />
            {c.label}
          </label>
        ))}
      </div>
    </div>
  );
}

function MoreOptions({ w, job, change }: { w: Wizard; job: Job; change: Change }) {
  const { settings } = job;
  const drives = w.choices.filter(
    (c) => c.kind === "shuttle" && settings.destinations.includes(c.key),
  );
  return (
    <details>
      <summary className="cursor-pointer text-xs text-muted hover:text-fg">More options</summary>
      <div className="mt-2 flex flex-col gap-3">
        <Checksums settings={settings} change={change} />
        {drives.map((c) => (
          <DrivePath
            key={c.key}
            choice={c}
            settings={settings}
            paths={w.setup.paths}
            change={change}
          />
        ))}
      </div>
    </details>
  );
}

function JobSettingsPanel({ w, job }: { w: Wizard; job: Job }) {
  const { form, set, setup, choices } = w;
  const { key, settings } = job;
  const workflow = setup.workflows.find((f) => f.uuid === key);
  const change: Change = (next) => set({ jobs: { ...form.jobs, [key]: { ...settings, ...next } } });
  const addFolder = async () => {
    const folder = await bridge().shell.chooseFolder();
    if (!folder) return;
    const destinations = [...new Set([...settings.destinations, folder])];
    set({
      folders: [...new Set([...form.folders, folder])],
      jobs: { ...form.jobs, [key]: { ...settings, destinations } },
    });
  };
  return (
    <div className="flex flex-col gap-3 border-t border-line px-3 py-3">
      {choices.map((c) => (
        <ChoiceRow
          key={c.key}
          choice={c}
          name={c.kind === "locations" ? locationsName(w, key) : c.label}
          detail={c.volumePath}
          checked={settings.destinations.includes(c.key)}
          onToggle={() => change({ destinations: toggled(settings.destinations, c.key) })}
        />
      ))}
      <div>
        <Button
          size="sm"
          variant="ghost"
          icon={<FolderPlus size={13} />}
          onClick={() => void addFolder()}
        >
          Add a folder…
        </Button>
      </div>
      <Verification settings={settings} change={change} />
      {workflow?.kind === "full" && (
        <ResolveFields
          workflow={workflow}
          value={settings.resolve}
          onChange={(resolve) => change({ resolve })}
        />
      )}
      <MoreOptions w={w} job={job} change={change} />
    </div>
  );
}

const locationsName = (w: Wizard, key: string) =>
  jobLocations(w.preview, key).join(" + ") || "Your paths' locations";

function summary(w: Wizard, { key, settings }: Job): string {
  const drives = w.choices.filter(
    (c) => c.key !== LOCATIONS_KEY && settings.destinations.includes(c.key),
  );
  const places = [
    settings.destinations.includes(LOCATIONS_KEY) && locationsName(w, key),
    ...drives.map((c) => c.label),
  ].filter(Boolean);
  return [
    places.join(" + ") || "Nowhere yet",
    VERIFY.find((v) => v.value === settings.verify)?.summary,
    settings.resolve && "then Resolve",
  ]
    .filter(Boolean)
    .join(" · ");
}

function JobLine({ w, job }: { w: Wizard; job: Job }) {
  const [open, setOpen] = useState(false);
  const problem = jobBlock(w.context, job);
  // Something to settle opens the settings, and they stay open while it is being settled.
  if (problem && !open) setOpen(true);
  const name = job.key === HAND ? "By hand" : w.setup.workflowLabel(job.key);
  return (
    <li aria-label={name}>
      <div className="flex items-center gap-3 px-3 py-2 text-[13px]">
        {w.jobs.length > 1 && <span className="w-40 shrink-0 text-muted">{name}</span>}
        <span className="min-w-0 flex-1">{summary(w, job)}</span>
        <Button
          size="sm"
          variant="ghost"
          aria-label={`Change where to copy: ${name}`}
          disabled={problem !== null}
          onClick={() => setOpen(!open)}
        >
          {open ? "Close" : "Change"}
        </Button>
      </div>
      {open && <JobSettingsPanel w={w} job={job} />}
    </li>
  );
}

export function CopyTo({ w }: { w: Wizard }) {
  if (w.jobs.length === 0) return null;
  return (
    <section aria-label="Copy to" className="flex flex-col gap-1.5">
      <h3 className="text-xs font-medium text-muted">Copy to</h3>
      {w.locationsHint && <p className="text-[11px] text-warn">{w.locationsHint}</p>}
      <ul className="divide-y divide-line rounded-md border border-line">
        {w.jobs.map((job) => (
          <JobLine key={job.key} w={w} job={job} />
        ))}
      </ul>
    </section>
  );
}
