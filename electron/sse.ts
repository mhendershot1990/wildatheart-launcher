// A Server-Sent Events parser (WHATWG HTML §9.2) for the server's GET /api/v1/events stream:
//
//   : connected          comment (ignored)
//   retry: 3000          reconnection delay in ms
//
//   event: roll.secured
//   data: {"uuid": "...", "project": "..."}
//   id: 01a2...
//
// Lines end in \n, \r\n or \r; a blank line dispatches the event. Blocks without data are not
// dispatched. Chunks may split anywhere, including between \r and \n.

export interface ServerEvent {
  type: string;
  id?: string;
  data: unknown;
}

/** Until the server sends `retry:` (it does, on connect). */
export const DEFAULT_RETRY_MS = 1_000;
const MAX_BACKOFF_MS = 30_000;

/** The server's retry delay after a stream that opened, doubling while connecting fails. */
export function reconnectDelay(retryMs: number, failures: number): number {
  return Math.min(retryMs * 2 ** failures, MAX_BACKOFF_MS);
}

export interface Parsed {
  events: ServerEvent[];
  /** The last `retry:` value in this chunk, in ms. */
  retry?: number;
}

function decodeData(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

/** "field: value" → [field, value], dropping one space after the colon. */
function splitField(line: string): [string, string] {
  const colon = line.indexOf(":");
  if (colon === -1) return [line, ""];
  const value = line.slice(colon + 1);
  return [line.slice(0, colon), value.startsWith(" ") ? value.slice(1) : value];
}

export class SseParser {
  private buffer = "";
  private type = "";
  private id: string | undefined;
  private data: string[] = [];

  /** Feed a decoded chunk; returns the events it completed. */
  feed(chunk: string): Parsed {
    this.buffer += chunk;
    const out: Parsed = { events: [] };
    // Keep a trailing \r: its \n may be in the next chunk.
    let match = /\r\n|\r(?=.)|\n/s.exec(this.buffer);
    while (match) {
      const line = this.buffer.slice(0, match.index);
      this.buffer = this.buffer.slice(match.index + match[0].length);
      this.line(line, out);
      match = /\r\n|\r(?=.)|\n/s.exec(this.buffer);
    }
    return out;
  }

  private line(line: string, out: Parsed): void {
    if (line === "") return this.dispatch(out);
    if (line.startsWith(":")) return;
    const [field, value] = splitField(line);
    if (Object.hasOwn(this.fields, field)) this.fields[field](value, out);
  }

  // Unknown fields are ignored.
  private readonly fields: Record<string, (value: string, out: Parsed) => void> = {
    event: (value) => (this.type = value),
    data: (value) => this.data.push(value),
    id: (value) => {
      if (!value.includes("\0")) this.id = value || undefined;
    },
    retry: (value, out) => {
      if (/^\d+$/.test(value)) out.retry = Number(value);
    },
  };

  private dispatch(out: Parsed): void {
    if (this.data.length > 0) {
      const event: ServerEvent = {
        type: this.type || "message",
        data: decodeData(this.data.join("\n")),
      };
      if (this.id) event.id = this.id;
      out.events.push(event);
    }
    // The last event id persists across events (spec); type and data reset.
    this.type = "";
    this.data = [];
  }
}
