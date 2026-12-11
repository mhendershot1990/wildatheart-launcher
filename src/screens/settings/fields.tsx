import { useState, type ReactNode } from "react";
import { FolderOpen } from "lucide-react";
import { bridge } from "@/api/client";
import { useUpdateSettings } from "@/api/mutations";
import { useSettings } from "@/api/queries";
import { Button } from "@/components/ui/Button";
import { Field, Input, Toggle } from "@/components/ui/Field";
import type { LauncherSettings } from "../../../shared/bridge";

type StringKey = {
  [K in keyof LauncherSettings]: LauncherSettings[K] extends string ? K : never;
}[keyof LauncherSettings];
type BoolKey = {
  [K in keyof LauncherSettings]: LauncherSettings[K] extends boolean ? K : never;
}[keyof LauncherSettings];

export function Section({
  title,
  body,
  children,
}: {
  title: string;
  body?: string;
  children: ReactNode;
}) {
  return (
    <section className="grid grid-cols-[220px_1fr] gap-8 border-b border-line py-6 last:border-0">
      <div>
        <h3 className="text-[13px] font-semibold">{title}</h3>
        {body && <p className="mt-1 text-xs text-muted">{body}</p>}
      </div>
      <div className="flex max-w-xl flex-col gap-4">{children}</div>
    </section>
  );
}

/** A text setting saved to the workstation's settings file when the field loses focus. */
interface InputProps {
  name: StringKey;
  label: string;
  hint?: string;
  folder?: boolean;
}

export function SettingInput(props: InputProps) {
  const settings = useSettings();
  if (!settings.data) return null;
  return <SettingInputField {...props} initial={settings.data[props.name]} />;
}

function SettingInputField({
  name,
  label,
  hint,
  folder,
  initial,
}: InputProps & { initial: string }) {
  const update = useUpdateSettings();
  const [value, setValue] = useState(initial);
  const save = (next: string) => {
    setValue(next);
    if (next !== initial) update.mutate({ [name]: next });
  };
  const choose = async () => {
    const picked = await bridge().shell.chooseFolder(value || undefined);
    if (picked) save(picked);
  };
  return (
    <Field label={label} hint={hint}>
      <div className="flex gap-2">
        <Input
          className="font-mono"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onBlur={() => save(value)}
        />
        {folder && (
          <Button icon={<FolderOpen size={14} />} onClick={() => void choose()}>
            Choose…
          </Button>
        )}
      </div>
    </Field>
  );
}

export function SettingToggle({ name, label }: { name: BoolKey; label: string }) {
  const settings = useSettings();
  const update = useUpdateSettings();
  return (
    <Toggle
      checked={settings.data?.[name] ?? false}
      onChange={(v) => update.mutate({ [name]: v })}
      label={label}
    />
  );
}
