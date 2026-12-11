import { net, type WebContents } from "electron";
import type { EventStreamState } from "../shared/bridge";
import { onServerEvent } from "./engine";
import { apiUrl, baseHeaders } from "./http";
import { DEFAULT_RETRY_MS, reconnectDelay, SseParser } from "./sse";

// Reads the server's SSE stream (GET /api/v1/events, dev-docs/04 §Live events) and forwards each
// event to the renderer. Reconnects with Last-Event-ID after the server's `retry:` delay, backing
// off while it stays unreachable; the server replays 10 minutes.

let controller: AbortController | null = null;
// Kept across reconnects: the server replays what came after lastEventId.
const stream = { lastEventId: undefined as string | undefined, retryMs: DEFAULT_RETRY_MS };

async function readStream(body: ReadableStream<Uint8Array>, target: WebContents): Promise<void> {
  const decoder = new TextDecoder();
  const sse = new SseParser();
  for await (const chunk of body as unknown as AsyncIterable<Uint8Array>) {
    const { events, retry } = sse.feed(decoder.decode(chunk, { stream: true }));
    if (retry !== undefined) stream.retryMs = retry;
    for (const event of events) {
      if (event.id) stream.lastEventId = event.id;
      onServerEvent(event.type);
      target.send("events:event", event);
    }
  }
}

async function connectOnce(
  target: WebContents,
  signal: AbortSignal,
  onOpen: () => void,
): Promise<EventStreamState> {
  const headers: Record<string, string> = { ...baseHeaders(), Accept: "text/event-stream" };
  if (stream.lastEventId) headers["Last-Event-ID"] = stream.lastEventId;
  const res = await net.fetch(apiUrl("/events"), { headers, signal });
  if (res.status === 401) return "unauthenticated";
  if (!res.ok || !res.body) return "closed";
  target.send("events:state", "open");
  onOpen();
  await readStream(res.body, target);
  return "closed";
}

async function run(target: WebContents, signal: AbortSignal): Promise<void> {
  let failures = 0;
  while (!signal.aborted && !target.isDestroyed()) {
    target.send("events:state", "connecting");
    let opened = false;
    const state = await connectOnce(target, signal, () => (opened = true)).catch(
      () => "closed" as const,
    );
    if (signal.aborted || target.isDestroyed()) return;
    target.send("events:state", state);
    if (state === "unauthenticated") return;
    failures = opened ? 0 : failures + 1;
    await new Promise((resolve) => setTimeout(resolve, reconnectDelay(stream.retryMs, failures)));
  }
}

export function startEvents(target: WebContents): void {
  stopEvents();
  controller = new AbortController();
  void run(target, controller.signal);
}

export function stopEvents(): void {
  controller?.abort();
  controller = null;
}
