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
  // A rendered proxy is a project asset: it shows in an open clip's detail (GET /clips/{uuid}).
  asset: () => [["clip"]],
  // Job lists, the Proxies screen's job items and this workstation's jobs all sit under here.
  resolve_job: () => [["resolve-jobs"]],
  system: () => [keys.health],
};

/** The queries a server event changed (exported for tests). */
export function affectedKeys(event: ServerEvent): Keys {
  const affects = AFFECTS[event.type.split(".")[0]];
  return affects ? affects((event.data ?? {}) as Payload) : [];
}

/** How long events are collected before the queries they touched are refetched. */
export const COALESCE_MS = 1000;

/**
 * Collects the queries events touch and refetches each at most once per COALESCE_MS. A query
 * still fetching (a multi-page clip list can take a few seconds) is left to finish and refetched
 * on a later tick, rather than restarted from page one by every event in a storm.
 */
export function createInvalidator(client: QueryClient, delayMs = COALESCE_MS) {
  const pending = new Map<string, readonly unknown[]>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  const schedule = () => {
    timer ??= setTimeout(flush, delayMs);
  };
  function flush() {
    timer = null;
    for (const [id, queryKey] of pending) {
      if (client.isFetching({ queryKey }) > 0) continue;
      pending.delete(id);
      void client.invalidateQueries({ queryKey }, { cancelRefetch: false });
    }
    if (pending.size > 0) schedule();
  }
  return {
    push(event: ServerEvent) {
      for (const key of affectedKeys(event)) pending.set(JSON.stringify(key), key);
      if (pending.size > 0) schedule();
    },
    dispose() {
      if (timer) clearTimeout(timer);
      timer = null;
      pending.clear();
    },
  };
}

/** Starts the event stream while signed in; returns its connection state. */
export function useLiveEvents(enabled: boolean, onUnauthenticated: () => void): EventStreamState {
  const client = useQueryClient();
  const [state, setState] = useState<EventStreamState>("closed");
  useEffect(() => {
    if (!enabled) return;
    const b = bridge();
    const invalidator = createInvalidator(client);
    const offEvent = b.events.onEvent((event) => invalidator.push(event));
    const offState = b.events.onState((next) => {
      setState(next);
      if (next === "unauthenticated") onUnauthenticated();
    });
    void b.events.start();
    return () => {
      offEvent();
      invalidator.dispose();
      offState();
      void b.events.stop();
    };
  }, [enabled, client, onUnauthenticated]);
  return state;
}
