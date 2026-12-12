import { useRecipes, useWorkstations } from "@/api/resolveQueries";
import type { JobTargetKind } from "@/api/resolveTypes";
import { useResolveReadiness } from "@/api/useResolveReadiness";
import { useSession } from "@/state/session";

// Whether "Send to Resolve" can be used, and which job targets are available. Anything that
// can't work is disabled with the reason instead of failing on click.

/** Roles with resolve_jobs.send on the server (dev-docs/04 §Resolve jobs). */
const SENDERS = new Set(["admin", "producer", "editor", "assistant"]);

export const PLUGIN_NOT_BUILT = "The Resolve plugin can't run jobs yet (not built).";

export interface TargetOption {
  kind: JobTargetKind;
  label: string;
  /** Why it can't be chosen; null when it can. */
  disabled: string | null;
}

/** Null when the user may open the send dialog, else why not. */
export function useSendBlocked(): string | null {
  const role = useSession().info?.user.role;
  const recipes = useRecipes();
  if (role && !SENDERS.has(role)) return "Viewers can't send jobs to Resolve.";
  if (recipes.isError) return "Couldn't load the job recipes from the server.";
  if (recipes.data?.length === 0) return "The server has no job recipes yet; a producer adds one.";
  return null;
}

function thisMachine(reason: string | null | undefined): TargetOption {
  return {
    kind: "workstation",
    label: "This workstation (headless Resolve)",
    disabled: reason === undefined ? "Checking Resolve on this Mac…" : reason,
  };
}

/** The targets in the send dialog, in order of preference. */
export function useTargets(): TargetOption[] {
  const { readiness } = useResolveReadiness();
  const isAdmin = useSession().info?.user.role === "admin";
  const nodes = useWorkstations(isAdmin).data?.filter((w) => w.is_render_node);
  return [
    thisMachine(readiness ? readiness.here.reason : undefined),
    {
      kind: "any_render_node",
      label: "Any render node",
      disabled: nodes?.length === 0 ? "No workstation is a render node on the server." : null,
    },
    { kind: "session", label: "My open Resolve (plugin)", disabled: PLUGIN_NOT_BUILT },
  ];
}
