import { useState, type ReactNode } from "react";
import { Calendar, ChevronDown, ChevronRight, Disc3, Video } from "lucide-react";
import type { Lookups } from "@/api/lookups";
import type { Roll, Uuid } from "@/api/types";
import { Dot } from "@/components/ui/StatusPill";
import { cx } from "@/lib/cx";
import { dayLabel } from "@/lib/format";
import { toneFor } from "@/lib/status";

export interface RollFilter {
  day?: Uuid | null;
  camera?: Uuid | null;
  roll?: Uuid;
}

interface Props {
  rolls: Roll[];
  lookups: Lookups;
  value: RollFilter;
  onChange: (f: RollFilter) => void;
}

function Row({
  depth,
  active,
  onClick,
  children,
}: {
  depth: number;
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{ paddingLeft: 8 + depth * 14 }}
      className={cx(
        "flex w-full items-center gap-1.5 rounded py-1 pr-2 text-left text-[12.5px]",
        active ? "bg-accent/12 text-fg" : "text-muted hover:bg-hover hover:text-fg",
      )}
    >
      {children}
    </button>
  );
}

function CameraNode({
  day,
  camera,
  rolls,
  lookups,
  value,
  onChange,
}: Props & { day: Uuid | null; camera: Uuid | null }) {
  const cam = lookups.camera(camera);
  const isActive = value.day === day && value.camera === camera && !value.roll;
  return (
    <div>
      <Row depth={1} active={isActive} onClick={() => onChange({ day, camera })}>
        <Video size={13} /> {cam ? `Camera ${cam.label}` : "No camera"}
        <span className="ml-auto truncate text-[10.5px] text-faint">{cam?.model ?? ""}</span>
      </Row>
      {rolls.map((r) => (
        <Row
          key={r.uuid}
          depth={2}
          active={value.roll === r.uuid}
          onClick={() => onChange({ day, camera, roll: r.uuid })}
        >
          <Disc3 size={13} /> <span className="font-mono">{r.name}</span>
          <span className="ml-auto">
            <Dot tone={toneFor(r.status)} />
          </span>
        </Row>
      ))}
    </div>
  );
}

function DayNode(props: Props & { day: Uuid | null }) {
  const { day, rolls, lookups, value, onChange } = props;
  const [open, setOpen] = useState(true);
  const shootDay = lookups.day(day);
  const cameraIds = [...new Set(rolls.map((r) => r.camera_uuid))];
  return (
    <div>
      <Row
        depth={0}
        active={value.day === day && value.camera === undefined}
        onClick={() => onChange({ day })}
      >
        <span
          onClick={(e) => {
            e.stopPropagation();
            setOpen(!open);
          }}
        >
          {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
        </span>
        <Calendar size={13} />{" "}
        {shootDay ? `Day ${dayLabel(shootDay.day_number).slice(1)}` : "Unassigned"}
        <span className="ml-auto text-[11px] text-faint">{shootDay?.date?.slice(5) ?? ""}</span>
      </Row>
      {open &&
        cameraIds.map((cam) => (
          <CameraNode
            key={cam ?? "none"}
            {...props}
            camera={cam}
            rolls={rolls.filter((r) => r.camera_uuid === cam)}
          />
        ))}
    </div>
  );
}

export function RollTree(props: Props) {
  const dayIds = [...new Set(props.rolls.map((r) => r.shoot_day_uuid))].sort(
    (a, b) => (props.lookups.day(a)?.day_number ?? 1e9) - (props.lookups.day(b)?.day_number ?? 1e9),
  );
  return (
    <div className="flex flex-col gap-0.5 p-2">
      <Row depth={0} active={props.value.day === undefined} onClick={() => props.onChange({})}>
        All footage
        <span className="ml-auto text-[11px] text-faint">{props.rolls.length} rolls</span>
      </Row>
      {dayIds.map((d) => (
        <DayNode
          key={d ?? "none"}
          {...props}
          day={d}
          rolls={props.rolls.filter((r) => r.shoot_day_uuid === d)}
        />
      ))}
    </div>
  );
}
