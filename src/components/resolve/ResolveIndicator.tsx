import { Link } from "react-router";
import { useResolveReadiness } from "@/api/useResolveReadiness";
import { Dot } from "@/components/ui/StatusPill";

/** Title-bar dot for this Mac's Resolve; opens Settings → This Mac with the checks and fixes. */
export function ResolveIndicator() {
  const { readiness } = useResolveReadiness();
  const tone = readiness?.tone ?? "idle";
  const title = readiness?.summary ?? "Checking Resolve…";
  return (
    <Link
      to="/settings?tab=mac&more"
      className="flex items-center gap-1.5 hover:text-fg"
      title={title}
      aria-label={`Resolve: ${title}`}
    >
      <Dot tone={tone} />
      Resolve
    </Link>
  );
}
