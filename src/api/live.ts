import { useEffect, useState } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { EventStreamState, ServerEvent } from "../../shared/bridge";
import { bridge } from "./client";
import { keys } from "./keys";

// Server-sent events carry ids and summaries only; we refetch what the screen shows
// (dev-docs/04 §Live events).

function invalidateFor(client: QueryClient, event: ServerEvent): void {
  const data = (event.data ?? {}) as { uuid?: string; project?: string };
  const refresh = (queryKey: readonly unknown[]) => void client.invalidateQueries({ queryKey });
  switch (event.type.split(".")[0]) {
    case "offload":
    case "issue":
      refresh(["offloads"]);
      refresh(["offload"]);
      refresh(keys.projects);
      break;
    case "roll":
    case "clip":
    case "project":
      refresh(keys.projects);
      break;
    case "proxy_job":
      refresh(["proxy-jobs"]);
      if (data.project) refresh(keys.clips(data.project));
      break;
    case "system":
      refresh(keys.health);
      break;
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
