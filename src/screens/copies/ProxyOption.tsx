import { useState } from "react";
import type { CopyChoices, TypeChoice } from "@/api/copyChoices";
import { useUpdateSettings } from "@/api/mutations";
import { useProxySetup } from "@/api/proxies";
import { useSettings } from "@/api/queries";
import { Input, Select } from "@/components/ui/Field";
import type { ServerCopy } from "../../../shared/copies";
import type { ProxySetup } from "../../../shared/proxies";

/** Why this Mac can't make them, if so. */
function problemOf(
  setup: ProxySetup | undefined,
  type: TypeChoice | undefined,
  { locations }: CopyChoices,
): string | undefined {
  if (setup?.problem) return setup.problem;
  const storage = locations.find(({ key }) => key === type?.location);
  if (type?.location && !storage?.on_this_mac)
    return "This Mac has no folder for their storage. Choose one in Settings, This Mac.";
}

function PresetSelect({
  presets,
  value,
  onChange,
}: {
  presets: string[];
  value: string;
  onChange: (preset: string) => void;
}) {
  return (
    <div className="w-56">
      <Select aria-label="Render preset" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="" disabled>
          Choose a render preset
        </option>
        {presets.map((name) => (
          <option key={name}>{name}</option>
        ))}
      </Select>
    </div>
  );
}

/** A name that exists is opened; a new one makes a project. */
function ProjectInput({
  value,
  onChange,
  onDone,
}: {
  value: string;
  onChange: (project: string) => void;
  onDone: () => void;
}) {
  return (
    <label className="flex items-center gap-2 text-muted">
      Resolve project
      <Input
        className="w-48"
        title="Type a new name to make a new project"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onDone}
      />
    </label>
  );
}

/** What can be made from these types, and whether this Mac can. */
function useProxies(choices: CopyChoices, copied: string[]) {
  // The server says what can be made from what; the first one that fits is used.
  const type = choices.derived.find(({ made_from }) => made_from.some((t) => copied.includes(t)));
  const setup = useProxySetup(type !== undefined).data;
  const settings = useSettings().data;
  return {
    type,
    presets: setup?.presets ?? [],
    preset: setup?.presets.find((name) => name === settings?.proxyPreset),
    problem: problemOf(setup, type, choices),
    canMake: setup !== undefined && !problemOf(setup, type, choices),
  };
}

/** The Resolve project: what is typed, or the last one used. */
function useProject() {
  const [typed, setTyped] = useState<string | null>(null);
  const saved = useSettings().data?.proxyProject ?? "";
  const update = useUpdateSettings();
  const project = (typed ?? saved).trim();
  const save = () => {
    if (project) update.mutate({ proxyProject: project });
  };
  const input = <ProjectInput value={typed ?? saved} onChange={setTyped} onDone={save} />;
  return { project, input };
}

/** "Make proxies when the copy is done", for copies whose clips can have them. */
export function useProxyOption(choices: CopyChoices, copied: string[]) {
  const [isOn, setOn] = useState(false);
  const update = useUpdateSettings();
  const { project, input } = useProject();
  const { type, presets, preset, problem, canMake } = useProxies(choices, copied);
  if (!type) return { option: null, isReady: true, addTo: (ask: ServerCopy) => ask };
  const isMaking = isOn && canMake;
  const isFilledIn = preset !== undefined && project !== "";

  const addTo = (ask: ServerCopy): ServerCopy =>
    isMaking && isFilledIn && type.made_from.includes(ask.type)
      ? { ...ask, proxies: { type: type.key, label: type.label, preset, project } }
      : ask;

  const option = (
    <div className="flex h-8 items-center gap-3 text-xs">
      <label className="flex items-center gap-2 text-[13px]">
        <input
          type="checkbox"
          checked={isMaking}
          disabled={!canMake}
          onChange={(e) => setOn(e.target.checked)}
        />
        Make {type.label.toLowerCase()} when the copy is done
      </label>
      {isMaking && (
        <>
          <PresetSelect
            presets={presets}
            value={preset ?? ""}
            onChange={(proxyPreset) => update.mutate({ proxyPreset })}
          />
          {input}
        </>
      )}
      {problem && <span className="text-muted">{problem}</span>}
    </div>
  );
  return { option, addTo, isReady: !isMaking || isFilledIn };
}
