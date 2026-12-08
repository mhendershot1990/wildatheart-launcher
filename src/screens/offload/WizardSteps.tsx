import { Check } from "lucide-react";
import { Field, Input, Select } from "@/components/ui/Field";
import { cx } from "@/lib/cx";
import { formatBytes } from "@/lib/format";
import { formatLabel } from "@/lib/status";
import { volumes } from "@/mock/offload";
import { cameras, projects, shootDays } from "@/mock/projects";
import type { MountedVolume } from "@/types/api";

export interface RollForm {
  roll: string;
  camera: string;
  day: number;
  destinations: string[];
}

export function StepBar({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="mb-5 flex items-center gap-2">
      {steps.map((s, i) => (
        <li key={s} className="flex flex-1 items-center gap-2 text-xs">
          <span
            className={cx(
              "flex size-5 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold",
              i < current
                ? "bg-ok text-bg"
                : i === current
                  ? "bg-accent text-accent-fg"
                  : "bg-raised text-faint",
            )}
          >
            {i < current ? <Check size={11} /> : i + 1}
          </span>
          <span className={i === current ? "text-fg" : "text-muted"}>{s}</span>
          {i < steps.length - 1 && <span className="h-px flex-1 bg-line" />}
        </li>
      ))}
    </ol>
  );
}

export function RollStep({ form, set }: { form: RollForm; set: (f: Partial<RollForm>) => void }) {
  return (
    <div className="grid grid-cols-3 gap-4">
      <Field label="Roll name" hint="Usually the card label">
        <Input
          className="font-mono"
          value={form.roll}
          onChange={(e) => set({ roll: e.target.value })}
        />
      </Field>
      <Field label="Camera">
        <Select value={form.camera} onChange={(e) => set({ camera: e.target.value })}>
          {cameras.map((c) => (
            <option key={c.uuid} value={c.label}>
              {c.label} — {c.model}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Shoot day">
        <Select value={form.day} onChange={(e) => set({ day: Number(e.target.value) })}>
          {shootDays.map((d) => (
            <option key={d.uuid} value={d.day_number}>
              Day {d.day_number} · {d.date}
            </option>
          ))}
        </Select>
      </Field>
    </div>
  );
}

export function DestinationsStep({
  form,
  set,
}: {
  form: RollForm;
  set: (f: Partial<RollForm>) => void;
}) {
  const project = projects[0];
  const rel = project.destination_template
    .replace("{day:02}", String(form.day).padStart(2, "0"))
    .replace("{camera}", form.camera)
    .replace("{roll}", form.roll);
  const targets = volumes.filter((v) => v.kind === "nas" || v.kind === "shuttle");
  const toggle = (id: string) =>
    set({
      destinations: form.destinations.includes(id)
        ? form.destinations.filter((d) => d !== id)
        : [...form.destinations, id],
    });
  return (
    <div className="flex flex-col gap-2">
      {targets.map((v) => (
        <label key={v.id} className="flex items-start gap-3 rounded-md border border-line p-3">
          <input
            type="checkbox"
            className="mt-0.5 accent-accent"
            checked={form.destinations.includes(v.id)}
            onChange={() => toggle(v.id)}
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-[13px] font-medium">
              {v.name}{" "}
              <span className="text-[11px] font-normal text-faint">
                {formatBytes(v.free_bytes)} free
              </span>
            </div>
            <div className="truncate font-mono text-[11px] text-muted">
              {v.mount_path}/
              {v.kind === "nas" ? `${project.root_path}/${rel}` : `${project.code}/${rel}`}
            </div>
          </div>
        </label>
      ))}
      <p
        className={cx(
          "text-[11px]",
          form.destinations.length < project.required_copies ? "text-warn" : "text-faint",
        )}
      >
        This project needs {project.required_copies} verified copies before the card is safe to
        format.
      </p>
    </div>
  );
}

export function ReviewStep({ source, form }: { source: MountedVolume; form: RollForm }) {
  const rows: Array<[string, string]> = [
    ["Source", `${source.mount_path} (${formatLabel(source.detected_format ?? "generic")})`],
    ["Roll", `${form.roll} · Camera ${form.camera} · Day ${form.day}`],
    ["Files on card", "240 files · 512 GB (scanned)"],
    ["Clips grouped", "38 clips (RED rule v1)"],
    [
      "Destinations",
      form.destinations.map((id) => volumes.find((v) => v.id === id)?.name).join(", "),
    ],
    ["Verification", "OffShoot · xxHash64 · source + destination"],
  ];
  return (
    <div className="divide-y divide-line rounded-md border border-line">
      {rows.map(([k, v]) => (
        <div key={k} className="flex gap-4 px-3 py-2 text-xs">
          <span className="w-32 shrink-0 text-faint">{k}</span>
          <span className="font-mono">{v}</span>
        </div>
      ))}
    </div>
  );
}
