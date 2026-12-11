import { AlertTriangle } from "lucide-react";
import { useCopydStatus } from "@/api/copyd";

/** Shown above the volumes when the copy engine isn't running, with the reason. */
export function EngineBanner() {
  const status = useCopydStatus().data;
  if (!status || status.helper === "ready") return null;
  const starting = status.helper === "starting" || status.helper === "restarting";
  return (
    <div className="mx-6 mb-4 flex items-start gap-2 rounded-md bg-warn/10 px-3 py-2 text-xs text-warn">
      <AlertTriangle size={14} className="mt-0.5 shrink-0" />
      <span>
        {starting ? "The copy engine is starting…" : "The copy engine isn't running."}
        {status.error && <span className="ml-1 text-muted">{status.error}</span>}
      </span>
    </div>
  );
}
