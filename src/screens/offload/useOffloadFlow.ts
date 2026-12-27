import { useCallback, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { bridge, errorMessage } from "@/api/client";
import { keys } from "@/api/keys";
import type {
  CommitOut,
  ManifestFile,
  OffloadRegistration,
  RegisteredOffload,
  ScanSummary,
  StartedOffload,
  TargetCheck,
} from "../../../shared/copyd";
import type { OffloadSource } from "./registration";
import { useStartActions } from "./startActions";

// The offload wizard's engine half (dev-docs/03 §1-3): scan the source with wah-copyd and read
// its file list, stage it on the server if it is big (so it can be previewed there),
// then register (commit) and start the copy in one go once everything is chosen.

export type FlowBusy = "scanning" | "staging" | "starting" | "checking" | "withdrawing";

export interface FlowState {
  busy?: FlowBusy;
  scan?: ScanSummary;
  files?: ManifestFile[];
  /** The registering offload of a big source (previewed with `{offload}`). */
  staged?: RegisteredOffload;
  commit?: CommitOut;
  /** Planned targets already at the destinations: the copy waits for the user's choice. */
  check?: TargetCheck;
  started?: StartedOffload;
  error?: string;
}

export function useOffloadFlow(project: string, source: OffloadSource) {
  const client = useQueryClient();
  const [state, setState] = useState<FlowState>({});
  const patch = (next: Partial<FlowState>) => setState((prev) => ({ ...prev, ...next }));
  // Set when the wizard is closed mid-way: whatever lands afterwards is withdrawn.
  const abandoned = useRef(false);
  const scanId = useRef<string | null>(null);
  const refresh = useCallback(() => {
    for (const key of [keys.offloads(project), keys.rolls(project), keys.copydJobs]) {
      void client.invalidateQueries({ queryKey: key });
    }
  }, [client, project]);
  const discard = () => {
    if (scanId.current)
      void bridge()
        .copyd.discard(scanId.current)
        .catch(() => undefined);
  };

  /** Scan (the source, or the kept scan's only folder) and read its file list. */
  const scanWith = async (scanIt: () => Promise<ScanSummary>): Promise<ScanSummary | null> => {
    patch({ busy: "scanning", error: undefined });
    try {
      const summary = await scanIt();
      scanId.current = summary.scanId;
      if (abandoned.current) return (discard(), null);
      const files = await bridge().copyd.manifest(summary.scanId);
      patch({ busy: undefined, scan: summary, files });
      return summary;
    } catch (err) {
      patch({ busy: undefined, error: errorMessage(err) });
      return null;
    }
  };
  const scan = () => scanWith(() => bridge().copyd.scan(source.path));
  /** "Use the inner folder instead": the main process finds it from the kept scan. */
  const scanInner = () => {
    const id = state.scan?.scanId;
    return id ? scanWith(() => bridge().copyd.scanInner(id)) : Promise.resolve(null);
  };

  /** Big sources: POST /offloads + manifest pages, so the server can preview all of it. */
  const stage = async (reg: OffloadRegistration): Promise<boolean> => {
    if (!state.scan) return false;
    if (state.staged) return true; // later changes go along with the commit
    patch({ busy: "staging", error: undefined });
    try {
      const staged = await bridge().copyd.stage(reg, state.scan.scanId);
      if (abandoned.current) return (discard(), false);
      patch({ busy: undefined, staged });
      refresh();
      return true;
    } catch (err) {
      patch({ busy: undefined, error: errorMessage(err) });
      return false;
    }
  };

  const { run, overwrite, withdraw } = useStartActions({
    addTo: source.offload?.uuid,
    state,
    patch,
    refresh,
    abandoned,
    client,
  });

  /** The wizard is going away without copying: withdraw whatever was registered for it. */
  const close = () => {
    abandoned.current = true;
    if (state.started) return;
    const uuid = state.commit?.offload.uuid;
    if (uuid)
      void bridge()
        .copyd.withdraw(uuid)
        .catch(() => undefined);
    discard();
  };

  return { state, scan, scanInner, stage, run, overwrite, withdraw, close };
}
