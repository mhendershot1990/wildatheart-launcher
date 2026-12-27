import { useResolveWaiting } from "@/api/resolveQueries";
import { Panel, PanelHeader } from "@/components/ui/Panel";

/** Full workflows that join the queue once their own copy is verified. */
export function Waiting() {
  const waiting = useResolveWaiting().data ?? [];
  if (waiting.length === 0) return null;
  return (
    <Panel>
      <PanelHeader
        title="Waiting for their copy"
        meta="They join the queue once the copy is verified. Drop one under Offloads."
      />
      <ul className="flex flex-col px-4 py-2">
        {waiting.map((part) => (
          <li key={part.copy_job_uuid} className="flex gap-3 py-1 text-xs">
            <span className="font-mono">{part.project_code}</span>
            <span className="font-mono font-medium">{part.roll}</span>
            <span className="text-muted">{part.workflow_label}</span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
