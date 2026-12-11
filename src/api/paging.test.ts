import { QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createInvalidator } from "./live";
import { fetchAll, type PageFetcher } from "./paging";
import { streamAll } from "./queries";
import type { Page } from "./types";

/** Pages of `size` over 0..total-1, with the cursor being the next row's index. */
function pager(total: number, size: number) {
  return vi.fn(async (cursor: string | undefined): Promise<Page<number>> => {
    const start = Number(cursor ?? 0);
    const end = Math.min(start + size, total);
    const items = Array.from({ length: end - start }, (_, i) => start + i);
    return { items, next_cursor: end < total ? String(end) : null };
  });
}

describe("fetchAll", () => {
  it("follows next_cursor through every page, reporting each", async () => {
    const fetchPage = pager(1200, 500);
    const onPage = vi.fn();
    const rows = await fetchAll(fetchPage, onPage);
    expect(rows).toHaveLength(1200);
    expect(fetchPage.mock.calls.map(([c]) => c)).toEqual([undefined, "500", "1000"]);
    expect(onPage.mock.calls.map(([r, done]) => [r.length, done])).toEqual([
      [500, false],
      [1000, false],
      [1200, true],
    ]);
  });

  it("stops on a repeated cursor instead of looping forever", async () => {
    const fetchPage = vi.fn(async () => ({ items: [1], next_cursor: "same" }));
    expect(await fetchAll(fetchPage)).toEqual([1, 1]);
    expect(fetchPage).toHaveBeenCalledTimes(2);
  });

  it("stops once the query is cancelled", async () => {
    const abort = new AbortController();
    const fetchPage: PageFetcher<number> = async (cursor) => {
      if (cursor) abort.abort();
      return { items: [1], next_cursor: String(Number(cursor ?? 0) + 1) };
    };
    await expect(fetchAll(fetchPage, undefined, abort.signal)).rejects.toThrow();
  });
});

describe("streamAll", () => {
  const key = { data: ["clips"], progress: ["clips-loading"] };

  it("shows pages as they arrive on the first load, then clears the progress", async () => {
    const client = new QueryClient();
    const seen: Array<[unknown, unknown]> = [];
    const fetchPage = pager(1200, 500);
    const spying: PageFetcher<number> = async (c) => {
      seen.push([
        (client.getQueryData(key.data) as number[] | undefined)?.length,
        client.getQueryData(key.progress),
      ]);
      return fetchPage(c);
    };
    expect(await streamAll(client, key, spying)).toHaveLength(1200);
    expect(seen).toEqual([
      [undefined, undefined],
      [500, 500],
      [1000, 1000],
    ]);
    expect(client.getQueryData(key.progress)).toBeNull();
  });

  it("keeps the whole old list on screen during a refetch", async () => {
    const client = new QueryClient();
    const old = Array.from({ length: 1200 }, (_, i) => i);
    client.setQueryData(key.data, old);
    const fetchPage = pager(1300, 500);
    const spying: PageFetcher<number> = async (c) => {
      expect(client.getQueryData(key.data)).toBe(old);
      return fetchPage(c);
    };
    expect(await streamAll(client, key, spying)).toHaveLength(1300);
  });
});

describe("createInvalidator", () => {
  afterEach(() => vi.useRealTimers());
  const clipEvent = { type: "clip.updated", data: { project: "p-1" } };

  it("refetches once per window however many events arrive", () => {
    vi.useFakeTimers();
    const client = new QueryClient();
    const spy = vi.spyOn(client, "invalidateQueries");
    const inv = createInvalidator(client, 1000);
    for (let i = 0; i < 200; i += 1) inv.push(clipEvent);
    expect(spy).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][1]).toEqual({ cancelRefetch: false });
    inv.dispose();
  });

  it("waits for a fetch in progress instead of restarting it", () => {
    vi.useFakeTimers();
    const client = new QueryClient();
    const spy = vi.spyOn(client, "invalidateQueries");
    const fetching = vi.spyOn(client, "isFetching").mockReturnValue(1);
    const inv = createInvalidator(client, 1000);
    inv.push(clipEvent);
    vi.advanceTimersByTime(3000);
    expect(spy).not.toHaveBeenCalled();
    fetching.mockReturnValue(0);
    vi.advanceTimersByTime(1000);
    expect(spy).toHaveBeenCalledTimes(1);
    inv.dispose();
  });
});
