import { useCallback, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { bridge, errorMessage } from "@/api/client";
import * as api from "@/api/endpoints";
import { keys } from "@/api/keys";
import type {
  CommitOut,
  OffloadRegistration,
  ScanSummary,
  StartedOffload,
} from "../../../shared/copyd";

// The offload wizard's engine half (dev-docs/03 §1-3): scan the source with wah-copyd, register
// it with the server (which answers with the plan preview), then start the copy. Each step is a
// separate bridge call so the person sees the plan before anything is copied.

export type FlowPhase = "form" | "scanning" | "registering" | "preview" | "starting" | "copying";

export interface FlowState {
  phase: FlowPhase;
  scan?: ScanSummary;
  commit?: CommitOut;
  started?: StartedOffload;
  error?: string;
}

export function useOffloadFlow(project: string) {
  const client = useQueryClient();
  const [state, setState] = useState<FlowState>({ phase: "form" });
  // Set when the wizard is closed mid-way: a registration that lands afterwards is withdrawn.
  const abandoned = useRef(false);
  const refresh = useCallback(() => {
    for (const key of [keys.offloads(project), keys.rolls(project), keys.copydJobs]) {
      void client.invalidateQueries({ queryKey: key });
    }
  }, [client, project]);
  const withdraw = useCallback(
    async (uuid: string) => {
      await api.offloads.cancel(uuid).catch(() => undefined);
      refresh();
    },
    [refresh],
  );

  /** Scan, then register: ends on `preview` with the server's plan, or back on `form` with an error. */
  const prepare = async (reg: OffloadRegistration) => {
    abandoned.current = false;
    setState({ phase: "scanning" });
    try {
      const scan = await bridge().copyd.scan(reg.source_root);
      if (abandoned.current) return;
      setState({ phase: "registering", scan });
      const commit = await bridge().copyd.register(reg, scan.scanId);
      if (abandoned.current) return void withdraw(commit.offload.uuid);
      setState({ phase: "preview", scan, commit });
      refresh();
    } catch (err) {
      setState({ phase: "form", error: errorMessage(err) });
    }
  };

  const start = async () => {
    const { commit } = state;
    if (!commit) return;
    setState({ ...state, phase: "starting", error: undefined });
    try {
      const started = await bridge().copyd.start(commit.offload.uuid);
      setState({ ...state, phase: "copying", started, error: undefined });
    } catch (err) {
      // The flow cancels the offload on the server when startJob fails; start over from the form.
      setState({ phase: "form", error: errorMessage(err) });
    }
    refresh();
  };

  /**
   * The wizard is going away (Discard, X, backdrop). A registered offload that never started is
   * withdrawn so it doesn't linger as `pending` (or, mid-registration, once it lands).
   */
  const close = async () => {
    if (state.phase === "scanning" || state.phase === "registering") abandoned.current = true;
    const uuid = state.commit?.offload.uuid;
    if (state.phase === "preview" && uuid) await withdraw(uuid);
  };

  return { state, prepare, start, close };
}
