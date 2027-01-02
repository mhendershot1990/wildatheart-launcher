import { useState, type ReactNode } from "react";
import { useUpdateSettings } from "@/api/mutations";
import { useSettings } from "@/api/queries";
import { Field, Input } from "@/components/ui/Field";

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

function ResolveAppField({ initial }: { initial: string }) {
  const update = useUpdateSettings();
  const [value, setValue] = useState(initial);
  const save = () => {
    if (value !== initial) update.mutate({ resolveAppPath: value });
  };
  return (
    <Field label="App">
      <Input
        className="font-mono"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onBlur={save}
      />
    </Field>
  );
}

/** Where Resolve is installed, for when it isn't in the usual folder. */
export function ResolveApp() {
  const settings = useSettings().data;
  return settings ? <ResolveAppField initial={settings.resolveAppPath} /> : null;
}
