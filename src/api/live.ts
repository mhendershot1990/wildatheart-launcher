import { useEffect, useState } from "react";
import type { EventStreamState } from "../../shared/bridge";
import { bridge } from "./client";

/** Keeps the server's live events open while signed in, and says whether they are. */
export function useLiveEvents(enabled: boolean, onUnauthenticated: () => void): EventStreamState {
  const [state, setState] = useState<EventStreamState>("closed");
  useEffect(() => {
    if (!enabled) return;
    const { events } = bridge();
    const offState = events.onState((next) => {
      setState(next);
      if (next === "unauthenticated") onUnauthenticated();
    });
    void events.start();
    return () => {
      offState();
      void events.stop();
    };
  }, [enabled, onUnauthenticated]);
  return state;
}
