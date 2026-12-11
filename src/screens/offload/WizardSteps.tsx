import { Check } from "lucide-react";
import type { Camera, Project, ShootDay, Uuid } from "@/api/types";
import { Field, Input, Select } from "@/components/ui/Field";
import { cx } from "@/lib/cx";
import { formatBytes } from "@/lib/format";
import { formatLabel } from "@/lib/status";
import type { MountedVolume } from "../../../shared/bridge";

export interface RollForm {
  roll: string;
  camera: Uuid | null;
  day: Uuid | null;
  /** Mount paths of the chosen destination volumes. */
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

interface RollStepProps {
  form: RollForm;
  set: (f: Partial<RollForm>) => void;
  cameras: Camera[];
  days: ShootDay[];
  existing: boolean;
}

export function RollStep({ form, set, cameras, days, existing }: RollStepProps) {
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-3 gap-4">
        <Field label="Roll name" hint="Usually the card label">
          <Input
            className="font-mono"
            value={form.roll}
            onChange={(e) => set({ roll: e.target.value })}
          />
        </Field>
        <Field label="Camera">
          <Select
            value={form.camera ?? ""}
            onChange={(e) => set({ camera: e.target.value || null })}
          >
            <option value="">Unassigned</option>
            {cameras.map((c) => (
              <option key={c.uuid} value={c.uuid}>
                {c.label} {c.model ? `— ${c.model}` : ""}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Shoot day">
          <Select value={form.day ?? ""} onChange={(e) => set({ day: e.target.value || null })}>
            <option value="">Unassigned</option>
            {days.map((d) => (
              <option key={d.uuid} value={d.uuid}>
                Day {d.day_number} {d.date ? `· ${d.date}` : ""}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      {existing && (
        <p className="rounded-md bg-warn/10 px-2.5 py-1.5 text-[11px] text-warn">
          Roll {form.roll} already exists in this project. Continuing registers a re-offload.
        </p>
      )}
    </div>
  );
}

export function destinationPath(
  project: Project,
  form: RollForm,
  labels: { day?: number; camera?: string },
) {
  return project.destination_template
    .replace("{day:02}", String(labels.day ?? 0).padStart(2, "0"))
    .replace("{camera}", labels.camera ?? "_")
    .replace("{roll}", form.roll);
}

interface DestinationsProps {
  form: RollForm;
  set: (f: Partial<RollForm>) => void;
  project: Project;
  targets: MountedVolume[];
  preview: string;
}

export function DestinationsStep({ form, set, project, targets, preview }: DestinationsProps) {
  const toggle = (path: string) =>
    set({
      destinations: form.destinations.includes(path)
        ? form.destinations.filter((d) => d !== path)
        : [...form.destinations, path],
    });
  return (
    <div className="flex flex-col gap-2">
      {targets.length === 0 && (
        <p className="text-xs text-muted">No NAS or shuttle drives are mounted.</p>
      )}
      {targets.map((v) => (
        <label
          key={v.mount_path}
          className="flex items-start gap-3 rounded-md border border-line p-3"
        >
          <input
            type="checkbox"
            className="mt-0.5 accent-accent"
            checked={form.destinations.includes(v.mount_path)}
            onChange={() => toggle(v.mount_path)}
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
              {v.kind === "nas" ? `${project.root_path}/${preview}` : `${project.code}/${preview}`}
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
        format. The server returns the final destination paths when the offload is registered.
      </p>
    </div>
  );
}

export function ReviewStep({ rows }: { rows: Array<[string, string]> }) {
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

export function reviewRows(
  source: MountedVolume,
  form: RollForm,
  labels: { day?: number; camera?: string },
  targets: MountedVolume[],
): Array<[string, string]> {
  return [
    ["Source", `${source.mount_path} (${formatLabel(source.detected_format ?? "generic")})`],
    ["Roll", `${form.roll} · Camera ${labels.camera ?? "—"} · Day ${labels.day ?? "—"}`],
    [
      "Destinations",
      targets
        .filter((t) => form.destinations.includes(t.mount_path))
        .map((t) => t.name)
        .join(", ") || "—",
    ],
    ["Next", "Scan card → register manifest with server → start in OffShoot"],
  ];
}
