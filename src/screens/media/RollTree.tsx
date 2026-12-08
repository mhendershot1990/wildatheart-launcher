import { useState } from "react";
import { Calendar, ChevronDown, ChevronRight, Disc3, Video } from "lucide-react";
import { Dot } from "@/components/ui/StatusPill";
import { cx } from "@/lib/cx";
import { toneFor } from "@/lib/status";
import { cameras, shootDays } from "@/mock/projects";
import type { Roll } from "@/types/api";

export type RollFilter = { day?: number; camera?: string; roll?: string };

interface Props {
  rolls: Roll[];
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
  children: React.ReactNode;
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

function DayNode({ day, rolls, value, onChange }: Props & { day: number }) {
  const [open, setOpen] = useState(true);
  const dayRolls = rolls.filter((r) => r.day_number === day);
  const camerasOnDay = cameras.filter((c) => dayRolls.some((r) => r.camera === c.label));
  const isDay = value.day === day && !value.camera && !value.roll;
  return (
    <div>
      <Row depth={0} active={isDay} onClick={() => onChange({ day })}>
        <span
          onClick={(e) => {
            e.stopPropagation();
            setOpen(!open);
          }}
        >
          {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
        </span>
        <Calendar size={13} /> Day {String(day).padStart(2, "0")}
        <span className="ml-auto text-[11px] text-faint">
          {shootDays.find((d) => d.day_number === day)?.date.slice(5)}
        </span>
      </Row>
      {open &&
        camerasOnDay.map((cam) => (
          <div key={cam.uuid}>
            <Row
              depth={1}
              active={value.day === day && value.camera === cam.label && !value.roll}
              onClick={() => onChange({ day, camera: cam.label })}
            >
              <Video size={13} /> Camera {cam.label}
              <span className="ml-auto truncate text-[10.5px] text-faint">{cam.model}</span>
            </Row>
            {dayRolls
              .filter((r) => r.camera === cam.label)
              .map((r) => (
                <Row
                  key={r.uuid}
                  depth={2}
                  active={value.roll === r.name}
                  onClick={() => onChange({ day, camera: cam.label, roll: r.name })}
                >
                  <Disc3 size={13} /> <span className="font-mono">{r.name}</span>
                  <span className="ml-auto">
                    <Dot tone={toneFor(r.status)} />
                  </span>
                </Row>
              ))}
          </div>
        ))}
    </div>
  );
}

export function RollTree(props: Props) {
  const days = [...new Set(props.rolls.map((r) => r.day_number))].sort();
  return (
    <div className="flex flex-col gap-0.5 p-2">
      <Row depth={0} active={!props.value.day} onClick={() => props.onChange({})}>
        All footage
        <span className="ml-auto text-[11px] text-faint">{props.rolls.length} rolls</span>
      </Row>
      {days.map((d) => (
        <DayNode key={d} day={d} {...props} />
      ))}
    </div>
  );
}
