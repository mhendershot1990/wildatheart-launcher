import type { Workflow } from "@/api/types";
import { SendFields } from "../transcode/JobFields";
import { EMPTY_CHOICES, hasSync, type SendChoices } from "../transcode/jobForm";
import { useTargets } from "../transcode/sendGate";

/** A Full workflow's Resolve steps, for this copy: whether, where and how they run. */
export function ResolveFields(props: {
  workflow: Workflow;
  value: SendChoices | null;
  onChange: (value: SendChoices | null) => void;
}) {
  const { workflow, value, onChange } = props;
  const targets = useTargets();
  return (
    <div className="flex flex-col gap-3 border-t border-line pt-3">
      <label className="flex items-center gap-2 text-[13px] font-medium">
        <input
          type="checkbox"
          className="accent-accent"
          checked={value !== null}
          onChange={() => onChange(value ? null : EMPTY_CHOICES)}
        />
        Then run in Resolve
        <span className="text-[11px] font-normal text-faint">
          Waits until this copy is verified
        </span>
      </label>
      {value && (
        <SendFields
          form={value}
          set={(patch) => onChange({ ...value, ...patch })}
          targets={targets}
          sync={hasSync(workflow)}
        />
      )}
    </div>
  );
}
