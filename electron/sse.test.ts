// @vitest-environment node
import { describe, expect, it } from "vitest";
import { reconnectDelay, SseParser } from "./sse";

// Byte-for-byte what wah-server sends (FastAPI EventSourceResponse), captured from a dev server.
const CONNECT = ": connected\nretry: 3000\n\n";
const CLIP = 'event: clip.updated\ndata: {"uuid": "c-1", "project": "p-1"}\nid: 01a26698-878b\n\n';

describe("SseParser", () => {
  it("skips the connect comment and takes the server's retry delay", () => {
    expect(new SseParser().feed(CONNECT)).toEqual({ events: [], retry: 3000 });
  });

  it("parses the server's events with their type, JSON data and id", () => {
    const { events } = new SseParser().feed(CONNECT + CLIP + ": ping\n\n");
    expect(events).toEqual([
      { type: "clip.updated", id: "01a26698-878b", data: { uuid: "c-1", project: "p-1" } },
    ]);
  });

  it("joins events split across chunks, including between \\r and \\n", () => {
    const parser = new SseParser();
    const wire = CLIP.replaceAll("\n", "\r\n");
    const cut = wire.indexOf("\r\n") + 1;
    expect(parser.feed(wire.slice(0, cut)).events).toEqual([]);
    expect(parser.feed(wire.slice(cut, cut + 20)).events).toEqual([]);
    expect(parser.feed(wire.slice(cut + 20)).events).toHaveLength(1);
  });

  it("keeps the last id for following events and defaults the type to message", () => {
    const parser = new SseParser();
    const { events } = parser.feed('id: e-1\ndata: "a"\n\ndata: line1\ndata: line2\n\n');
    expect(events).toEqual([
      { type: "message", id: "e-1", data: "a" },
      { type: "message", id: "e-1", data: "line1\nline2" },
    ]);
  });

  it("does not dispatch a block without data", () => {
    expect(new SseParser().feed("event: roll.secured\nid: x\n\n").events).toEqual([]);
  });
});

describe("reconnectDelay", () => {
  it("uses the server's retry after an open stream and backs off to 30 s while down", () => {
    expect(reconnectDelay(3000, 0)).toBe(3000);
    expect(reconnectDelay(3000, 2)).toBe(12_000);
    expect(reconnectDelay(3000, 10)).toBe(30_000);
  });
});

describe("SseParser fields", () => {
  it("ignores unknown fields, including Object prototype names", () => {
    const { events } = new SseParser().feed("constructor: x\ntoString: y\nfoo\ndata: 1\n\n");
    expect(events).toEqual([{ type: "message", data: 1 }]);
  });
});
