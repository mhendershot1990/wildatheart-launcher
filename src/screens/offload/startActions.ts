import type { QueryClient } from "@tanstack/react-query";
import type { RefObject } from "react";
import { bridge, errorMessage } from "@/api/client";
import { keys } from "@/api/keys";
import type { OffloadRegistration } from "../../../shared/copyd";
import { hasExisting } from "./existing";
import type { FlowState } from "./useOffloadFlow";

// Registering and starting the copy (useOffloadFlow's second half): commit, look for planned
// files already at the destinations, then start — or stop and let the user decide.

export interface StartCtx {
  /** The offload that gets more copy jobs; none: a new one is registered. */
  addTo?: string;
  state: FlowState;
  patch: (next: Partial<FlowState>) => void;
  refresh: () => void;
  /** The wizard was closed: whatever lands afterwards is withdrawn. */
  abandoned: RefObject<boolean>;
  client: QueryClient;
}

function send(reg: OffloadRegistration, scanId: string, addTo: string | undefined) {
  if (!addTo) return bridge().copyd.register(reg, scanId);
  const { jobs, tags, copy_rows, exclude } = reg;
  return bridge().copyd.addJobs(addTo, { jobs, tags, copy_rows, exclude }, scanId);
}

export function useStartActions({ addTo, state, patch, refresh, abandoned, client }: StartCtx) {
  const startCopy = async (uuid: string, overwrite: boolean): Promise<boolean> => {
    patch({ busy: "starting", error: undefined });
    const copyd = bridge().copyd;
    const started = await (overwrite ? copyd.start(uuid, { overwrite }) : copyd.start(uuid));
    patch({ busy: undefined, started, check: undefined });
    return true;
  };

  /**
   * Register (commit), look for planned targets already at the destinations, then start. If any
   * are there, stop with `check` set: the user excludes them, confirms the overwrite or cancels.
   * A refused commit leaves the offload staged for another try.
   */
  const run = async (reg: OffloadRegistration): Promise<boolean> => {
    if (!state.scan) return false;
    patch({ busy: "starting", error: undefined });
    try {
      const commit = await send(reg, state.scan.scanId, addTo);
      if (abandoned.current) return (await bridge().copyd.withdraw(commit.offload.uuid), false);
      patch({ commit, busy: "checking" });
      const check = await bridge().copyd.checkTargets(commit.offload.uuid);
      if (hasExisting(check)) return (patch({ busy: undefined, check }), false);
      return await startCopy(commit.offload.uuid, false);
    } catch (err) {
      patch({ busy: undefined, error: errorMessage(err) });
      return false;
    } finally {
      refresh();
      void client.invalidateQueries({ queryKey: keys.planPreview });
    }
  };

  /** The user confirmed replacing what the check found. */
  const overwrite = async (): Promise<boolean> => {
    if (!state.commit) return false;
    try {
      return await startCopy(state.commit.offload.uuid, true);
    } catch (err) {
      patch({ busy: undefined, error: errorMessage(err) });
      return false;
    } finally {
      refresh();
    }
  };

  /** Withdraw the registration the check stopped (the scan stays, to register again). */
  const withdraw = async (): Promise<boolean> => {
    const uuid = state.commit?.offload.uuid;
    if (!uuid) return true;
    patch({ busy: "withdrawing", error: undefined });
    try {
      await bridge().copyd.withdraw(uuid);
      patch({ busy: undefined, commit: undefined, check: undefined, staged: undefined });
      return true;
    } catch (err) {
      patch({ busy: undefined, error: errorMessage(err) });
      return false;
    } finally {
      refresh();
    }
  };
  return { run, overwrite, withdraw };
}
