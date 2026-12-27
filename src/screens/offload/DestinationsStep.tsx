import { Fragment } from "react";
import { FolderPlus } from "lucide-react";
import { bridge } from "@/api/client";
import type { ExtraChecksum, VerifyMode } from "@/api/types";
import { Button } from "@/components/ui/Button";
import { Field, Select } from "@/components/ui/Field";
import { formatBytes } from "@/lib/format";
import { jobLocations, type DestinationChoice } from "./destinations";
import { keyOptions, Pick } from "./Pick";
import { HAND, type JobSettings } from "./registration";
import { ResolveFields } from "./ResolveFields";
import type { PathOption } from "./setup";
import type { Wizard } from "./useWizard";

// One block per copy job: where it goes and how it is checked.

const VERIFY: Array<{ value: VerifyMode; label: string; hint: string }> = [
  { value: "none", label: "None", hint: "Only file sizes are compared." },
  { value: "verified", label: "Verified", hint: "Every copy is read back and checked." },
  {
    value: "verified_with_source",
    label: "Verified with source",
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
  /** Where on it the files go, or its path on this workstation. */
  detail: string;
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
          {choice.label}
          <span className="text-[11px] font-normal text-faint">
            {choice.kind === "locations" ? "Where the paths say" : "Shuttle"}
            {choice.freeBytes !== undefined && ` · ${formatBytes(choice.freeBytes)} free`}
          </span>
        </div>
        <div className="truncate font-mono text-[11px] text-muted">{props.detail}</div>
      </div>
    </label>
  );
}

function DrivePath(props: {
  choice: DestinationChoice;
  settings: JobSettings;
  paths: PathOption[];
  change: Change;
}) {
  const { choice, settings, paths, change } = props;
  return (
    <div className="ml-8 w-80">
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

type Change = (next: Partial<JobSettings>) => void;

function Verification({ settings, change }: { settings: JobSettings; change: Change }) {
  return (
    <div className="grid grid-cols-2 gap-4">
      <Field label="Verification" hint={VERIFY.find((v) => v.value === settings.verify)?.hint}>
        <Select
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
      <div className="flex flex-col gap-1.5">
        <span className="text-xs font-medium text-muted">Checksums (xxHash always)</span>
        <div className="flex flex-wrap gap-x-3 gap-y-1.5 pt-1">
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
    </div>
  );
}

function JobBlock({ w, job }: { w: Wizard; job: Wizard["jobs"][number] }) {
  const { form, set, setup, choices } = w;
  const { key, settings } = job;
  const name = key === HAND ? "Placed by hand" : setup.workflowLabel(key);
  const workflow = setup.workflows.find((f) => f.uuid === key);
  const locations = jobLocations(w.preview, key).join(", ");
  const change: Change = (next) => set({ jobs: { ...form.jobs, [key]: { ...settings, ...next } } });
  const addFolder = async () => {
    const folder = await bridge().shell.chooseFolder();
    if (!folder) return;
    const jobs = { ...settings, destinations: [...new Set([...settings.destinations, folder])] };
    set({
      folders: [...new Set([...form.folders, folder])],
      jobs: { ...form.jobs, [key]: jobs },
    });
  };
  return (
    <section aria-label={name} className="flex flex-col gap-2 rounded-lg border border-line p-3">
      <h3 className="text-[13px] font-semibold">{name}</h3>
      {choices.map((c) => (
        <Fragment key={c.key}>
          <ChoiceRow
            choice={c}
            detail={c.volumePath ?? locations}
            checked={settings.destinations.includes(c.key)}
            onToggle={() => change({ destinations: toggled(settings.destinations, c.key) })}
          />
          {c.kind === "shuttle" && settings.destinations.includes(c.key) && (
            <DrivePath choice={c} settings={settings} paths={setup.paths} change={change} />
          )}
        </Fragment>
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
    </section>
  );
}

export function DestinationsStep({ w }: { w: Wizard }) {
  return (
    <div className="flex flex-col gap-3">
      {w.locationsHint && <p className="text-[11px] text-warn">{w.locationsHint}</p>}
      {w.choices.length === 0 && (
        <p className="text-xs text-muted">No shuttle drives are mounted.</p>
      )}
      {w.jobs.length === 0 && (
        <p className="text-xs text-muted">Nothing is copied: the files are only skipped.</p>
      )}
      {w.jobs.map((job) => (
        <JobBlock key={job.key} w={w} job={job} />
      ))}
      <p className="text-[11px] text-faint">
        This project needs {w.project?.required_copies} verified copies before a card is safe to
        format.
      </p>
    </div>
  );
}
