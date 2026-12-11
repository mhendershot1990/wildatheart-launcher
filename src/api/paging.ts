import type { Page } from "./types";

// The server's list endpoints return at most 500 rows a page (`?limit=` is capped at 500) and a
// `next_cursor` to ask for the next page with; the last page has `next_cursor: null`.

export const PAGE_LIMIT = 500;

/** Fetches one page; `cursor` is undefined for the first page. */
export type PageFetcher<T> = (cursor: string | undefined) => Promise<Page<T>>;

/** Called after each page with every row so far; `done` on the last page. */
export type OnPage<T> = (rows: T[], done: boolean) => void;

// A guard against a server that keeps returning cursors: 2000 pages is a million rows.
const MAX_PAGES = 2000;

/**
 * Follows `next_cursor` until the last page and returns every row, in server order. Stops (and
 * throws) once `signal` is aborted, so a cancelled query stops fetching and reporting pages.
 */
export async function fetchAll<T>(
  fetchPage: PageFetcher<T>,
  onPage?: OnPage<T>,
  signal?: AbortSignal,
): Promise<T[]> {
  const rows: T[] = [];
  const seen = new Set<string>();
  let cursor: string | undefined;
  for (let n = 0; n < MAX_PAGES; n += 1) {
    const page = await fetchPage(cursor);
    signal?.throwIfAborted();
    for (const row of page.items) rows.push(row);
    const next = page.next_cursor;
    // A repeated cursor would loop forever: stop with what we have.
    const done = next === null || seen.has(next);
    onPage?.(rows.slice(), done);
    if (done) break;
    seen.add(next);
    cursor = next;
  }
  return rows;
}
