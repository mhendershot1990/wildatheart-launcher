import { useState } from "react";
import { Plus } from "lucide-react";
import { useCreateCamera, useCreateShootDay } from "@/api/mutations";
import type { ShootDay } from "@/api/types";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Field";

// Inline "add" controls for the roll step: path templates usually need a camera and a shoot day
// ({camera}, {session}), and a fresh project has neither.

/** server/src/wah_server/schemas/projects.py CAMERA_LABEL */
const CAMERA_LABEL = /^[A-Za-z0-9][A-Za-z0-9_-]{0,19}$/;

export function AddCamera({
  project,
  onAdded,
}: {
  project: string;
  onAdded: (uuid: string) => void;
}) {
  const create = useCreateCamera(project);
  const [label, setLabel] = useState("");
  const add = () =>
    create.mutate(label.trim(), { onSuccess: (c) => (setLabel(""), onAdded(c.uuid)) });
  return (
    <div className="flex gap-1.5">
      <Input
        aria-label="New camera label"
        className="h-7 w-20 font-mono text-xs"
        placeholder="A"
        value={label}
        onChange={(e) => setLabel(e.target.value)}
      />
      <Button
        size="sm"
        variant="ghost"
        icon={<Plus size={12} />}
        disabled={!CAMERA_LABEL.test(label.trim()) || create.isPending}
        onClick={add}
      >
        Camera
      </Button>
    </div>
  );
}

/** server/src/wah_server/schemas/projects.py DAY_LABEL ({session} in paths) */
const DAY_LABEL = /^[A-Za-z0-9][A-Za-z0-9 _.+-]{0,63}$/;

export function AddShootDay({
  project,
  days,
  onAdded,
}: {
  project: string;
  days: ShootDay[];
  onAdded: (uuid: string) => void;
}) {
  const create = useCreateShootDay(project);
  const [label, setLabel] = useState("");
  const next = Math.max(0, ...days.map((d) => d.day_number)) + 1;
  const today = new Date().toISOString().slice(0, 10);
  const trimmed = label.trim();
  const add = () =>
    create.mutate(
      { day_number: next, date: today, label: trimmed || null },
      { onSuccess: (d) => (setLabel(""), onAdded(d.uuid)) },
    );
  return (
    <div className="flex gap-1.5">
      <Input
        aria-label="New shoot day label"
        title="Optional. Used as {session} in paths; empty means the day number (01, 02 …)."
        className="h-7 w-32 text-xs"
        placeholder="Label (optional)"
        value={label}
        onChange={(e) => setLabel(e.target.value)}
      />
      <Button
        size="sm"
        variant="ghost"
        icon={<Plus size={12} />}
        disabled={(trimmed !== "" && !DAY_LABEL.test(trimmed)) || create.isPending}
        onClick={add}
      >
        Day {next} (today)
      </Button>
    </div>
  );
}
