import { useCallback, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { bridge, errorMessage } from "@/api/client";
import * as api from "@/api/endpoints";
import { keys } from "@/api/keys";
import type {
  CommitOut,
  ManifestFile,
  OffloadRegistration,
  RegisteredOffload,
  ScanSummary,
  StartedOffload,
} from "../../../shared/copyd";

// The offload wizard's engine half (dev-docs/03 §1-3): scan the source with wah-copyd and read
// its file list, optionally stage it on the server (a big card, so it can be previewed there),
// then register (commit) and start the copy in one go once everything is chosen.

export type FlowBusy = "scanning" | "staging" | "starting";

export interface FlowState {
  busy?: FlowBusy;
  scan?: ScanSummary;
  files?: ManifestFile[];
  /** The registering offload of a big card (previewed with `{offload}`). */
  staged?: RegisteredOffload;
  commit?: CommitOut;
  started?: StartedOffload;
  error?: string;
}

export function useOffloadFlow(project: string, sourcePath: string) {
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

  /** Scan the source and read its file list. */
  const scan = async (): Promise<ScanSummary | null> => {
    patch({ busy: "scanning", error: undefined });
    try {
      const summary = await bridge().copyd.scan(sourcePath);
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

  /** Big cards: POST /offloads + manifest pages, so the server can preview the whole card. */
  const stage = async (reg: OffloadRegistration): Promise<boolean> => {
    if (!state.scan) return false;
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

  /** Back past the destinations of a big card: withdraw the staged offload, keep the scan. */
  const unstage = async () => {
    if (!state.scan || !state.staged) return;
    patch({ staged: undefined });
    await bridge()
      .copyd.discard(state.scan.scanId, true)
      .catch(() => undefined);
    refresh();
  };

  /** Register (commit) and start. A refused commit leaves the offload staged for another try. */
  const run = async (reg: OffloadRegistration): Promise<boolean> => {
    if (!state.scan) return false;
    patch({ busy: "starting", error: undefined });
    try {
      const commit = await bridge().copyd.register(reg, state.scan.scanId);
      scanId.current = null; // committed: nothing staged is left to discard
      if (abandoned.current) return (await api.offloads.cancel(commit.offload.uuid), false);
      patch({ commit });
      const started = await bridge().copyd.start(commit.offload.uuid);
      patch({ busy: undefined, started });
      return true;
    } catch (err) {
      if (abandoned.current) discard();
      patch({ busy: undefined, error: errorMessage(err) });
      return false;
    } finally {
      refresh();
      void client.invalidateQueries({ queryKey: keys.planPreview });
    }
  };

  /** The wizard is going away without copying: withdraw whatever was registered for it. */
  const close = () => {
    abandoned.current = true;
    if (!state.started) discard();
  };

  return { state, scan, stage, unstage, run, close };
}
