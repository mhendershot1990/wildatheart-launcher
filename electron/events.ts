import { net, type WebContents } from "electron";
import type { EventStreamState, ServerEvent } from "../shared/bridge";
import { onServerEvent } from "./engine";
import { apiUrl, baseHeaders } from "./http";

// Reads the server's SSE stream (GET /api/v1/events, dev-docs/04 §Live events) and forwards each
// event to the renderer. Reconnects with Last-Event-ID and backoff; the server replays 10 minutes.

const MAX_BACKOFF_MS = 30_000;

let controller: AbortController | null = null;
let lastEventId: string | undefined;

function parseBlock(block: string): ServerEvent | null {
  let type = "message";
  let id: string | undefined;
  const data: string[] = [];
  for (const line of block.split("\n")) {
    if (line.startsWith("event:")) type = line.slice(6).trim();
    else if (line.startsWith("id:")) id = line.slice(3).trim();
    else if (line.startsWith("data:")) data.push(line.slice(5).trim());
  }
  if (data.length === 0) return null;
  try {
    return { type, id, data: JSON.parse(data.join("\n")) };
  } catch {
    return { type, id, data: data.join("\n") };
  }
}

async function readStream(body: ReadableStream<Uint8Array>, target: WebContents): Promise<void> {
  const decoder = new TextDecoder();
  let buffer = "";
  for await (const chunk of body as unknown as AsyncIterable<Uint8Array>) {
    buffer += decoder.decode(chunk, { stream: true }).replaceAll("\r\n", "\n");
    let split = buffer.indexOf("\n\n");
    while (split !== -1) {
      const event = parseBlock(buffer.slice(0, split));
      buffer = buffer.slice(split + 2);
      split = buffer.indexOf("\n\n");
      if (!event) continue;
      if (event.id) lastEventId = event.id;
      onServerEvent(event.type);
      target.send("events:event", event);
    }
  }
}

async function connectOnce(target: WebContents, signal: AbortSignal): Promise<EventStreamState> {
  const headers: Record<string, string> = { ...baseHeaders(), Accept: "text/event-stream" };
  if (lastEventId) headers["Last-Event-ID"] = lastEventId;
  const res = await net.fetch(apiUrl("/events"), { headers, signal });
  if (res.status === 401) return "unauthenticated";
  if (!res.ok || !res.body) return "closed";
  target.send("events:state", "open");
  await readStream(res.body, target);
  return "closed";
}

async function run(target: WebContents, signal: AbortSignal): Promise<void> {
  let backoff = 1_000;
  while (!signal.aborted && !target.isDestroyed()) {
    target.send("events:state", "connecting");
    const state = await connectOnce(target, signal).catch(() => "closed" as const);
    if (signal.aborted || target.isDestroyed()) return;
    target.send("events:state", state);
    if (state === "unauthenticated") return;
    await new Promise((resolve) => setTimeout(resolve, backoff));
    backoff = Math.min(backoff * 2, MAX_BACKOFF_MS);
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
