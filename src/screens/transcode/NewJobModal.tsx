import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Field, Select, Toggle } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { useNotWired } from "@/components/ui/Toast";
import { proxyPresets, rolls } from "@/mock/media";

// Later: POST /api/v1/proxy-jobs {project, preset, clips[], priority, rerender} with an Idempotency-Key.
export function NewJobModal({ clipCount, onClose }: { clipCount?: number; onClose: () => void }) {
  const notWired = useNotWired();
  const [rerender, setRerender] = useState(false);
  const [scope, setScope] = useState(clipCount ? "selection" : "rolls");
  return (
    <Modal
      title="New transcode job"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={notWired("Queue proxy job")}>
            Queue job
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field
          label="Preset"
          hint="Each preset maps to a render preset installed in Resolve Studio on the render nodes."
        >
          <Select defaultValue={proxyPresets.find((p) => p.is_default)?.uuid}>
            {proxyPresets.map((p) => (
              <option key={p.uuid} value={p.uuid}>
                {p.name} — {p.codec} {p.width}×{p.height}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Clips">
          <Select value={scope} onChange={(e) => setScope(e.target.value)}>
            {clipCount ? <option value="selection">Selected clips ({clipCount})</option> : null}
            <option value="rolls">Pick rolls…</option>
            <option value="missing">Every secured clip without this proxy</option>
          </Select>
        </Field>
        {scope === "rolls" && (
          <div className="grid grid-cols-3 gap-2">
            {rolls.map((r) => (
              <label
                key={r.uuid}
                className="flex items-center gap-2 rounded-md border border-line px-2.5 py-1.5 text-xs"
              >
                <input
                  type="checkbox"
                  defaultChecked={r.status === "secured"}
                  disabled={r.status === "registered"}
                  className="accent-accent"
                />
                <span className="font-mono">{r.name}</span>
                <span className="ml-auto text-faint">D{r.day_number}</span>
              </label>
            ))}
          </div>
        )}
        <Field label="Priority">
          <Select defaultValue="0">
            <option value="10">High (10)</option>
            <option value="5">Normal (5)</option>
            <option value="0">Low (0)</option>
          </Select>
        </Field>
        <Toggle
          checked={rerender}
          onChange={setRerender}
          label="Re-render clips that already have this proxy"
        />
        <p className="text-[11px] text-faint">
          Only clips that are secured (or partial with every essence file copied) can be queued.
          Render nodes claim jobs from the server queue and run Resolve headless.
        </p>
      </div>
    </Modal>
  );
}
