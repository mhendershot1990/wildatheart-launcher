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
  const next = Math.max(0, ...days.map((d) => d.day_number)) + 1;
  const today = new Date().toISOString().slice(0, 10);
  return (
    <Button
      size="sm"
      variant="ghost"
      icon={<Plus size={12} />}
      disabled={create.isPending}
      onClick={() =>
        create.mutate({ day_number: next, date: today }, { onSuccess: (d) => onAdded(d.uuid) })
      }
    >
      Day {next} (today)
    </Button>
  );
}
