import { useEffect, useState } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { EventStreamState, ServerEvent } from "../../shared/bridge";
import { bridge } from "./client";
import { keys } from "./keys";

// Server-sent events carry ids and summaries only; we refetch what the screen shows
// (dev-docs/04 §Live events).

type Payload = { project?: string; offload?: string; uuid?: string };
type Keys = ReadonlyArray<readonly unknown[]>;

const forProject = (data: Payload, key: (project: string) => readonly unknown[]): Keys =>
  data.project ? [key(data.project)] : [];

// Event type prefix → the queries to refetch. Keys are prefixes, so ["offloads"] covers every
// project and keys.projects covers each project's detail, rolls and clips.
const AFFECTS: Record<string, (data: Payload) => Keys> = {
  offload: () => [["offloads"], ["offload"], keys.projects],
  issue: () => [["offloads"], ["offload"], keys.projects],
  roll: () => [["offloads"], keys.projects],
  clip: (data) => forProject(data, keys.clips),
  project: () => [keys.projects],
  // A rendered proxy is an asset; the job's progress drives the proxy job list.
  asset: (data) => [["proxy-jobs"], ...forProject(data, keys.clips)],
  resolve_job: (data) => [["proxy-jobs"], ...forProject(data, keys.clips)],
  system: () => [keys.health],
};

/** Refetch what a server event changed (exported for tests). */
export function invalidateFor(client: QueryClient, event: ServerEvent): void {
  const affects = AFFECTS[event.type.split(".")[0]];
  if (!affects) return;
  for (const queryKey of affects((event.data ?? {}) as Payload)) {
    void client.invalidateQueries({ queryKey });
  }
}

/** Starts the event stream while signed in; returns its connection state. */
export function useLiveEvents(enabled: boolean, onUnauthenticated: () => void): EventStreamState {
  const client = useQueryClient();
  const [state, setState] = useState<EventStreamState>("closed");
  useEffect(() => {
    if (!enabled) return;
    const b = bridge();
    const offEvent = b.events.onEvent((event) => invalidateFor(client, event));
    const offState = b.events.onState((next) => {
      setState(next);
      if (next === "unauthenticated") onUnauthenticated();
    });
    void b.events.start();
    return () => {
      offEvent();
      offState();
      void b.events.stop();
    };
  }, [enabled, client, onUnauthenticated]);
  return state;
}
