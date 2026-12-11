import { Loader2 } from "lucide-react";
import { useClipsLoading } from "@/api/queries";
import { useProjectId } from "@/state/project";

/** "Loading clips… N so far" while the first load of a big project is still fetching pages. */
export function ClipsLoading() {
  const loaded = useClipsLoading(useProjectId());
  if (loaded === null) return null;
  return (
    <span role="status" className="flex items-center gap-1.5 text-[11px] text-faint">
      <Loader2 size={11} className="animate-spin" />
      {`Loading clips… ${loaded} so far`}
    </span>
  );
}
