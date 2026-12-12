import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ApiRequest, ApiResult } from "../../shared/bridge";
import { App } from "@/App";
import { installFakeBridge } from "@/test/fakeBridge";
import { clips } from "@/test/fixtures/media";
import { offloads, planLines } from "@/test/fixtures/offload";
import { useOffloadPlan, useOffloads } from "./queries";

afterEach(cleanup);

const ok = (data: unknown): ApiResult => ({ ok: true, status: 200, data });

/** Answers `path` from `rows` in pages of `limit`, cursor = next row's index; else the fixtures. */
function paged(
  path: RegExp,
  rows: unknown[],
  gate?: (cursor: string | undefined) => Promise<void>,
) {
  const bridge = installFakeBridge();
  const fake = bridge.api.request;
  const request = vi.fn(async (req: ApiRequest) => {
    if (!path.test(req.path)) return fake(req);
    const cursor = req.query?.cursor as string | undefined;
    await gate?.(cursor);
    const start = Number(cursor ?? 0);
    const end = Math.min(start + Number(req.query?.limit), rows.length);
    return ok({
      items: rows.slice(start, end),
      next_cursor: end < rows.length ? String(end) : null,
    });
  });
  bridge.api.request = request;
  return request;
}

const manyClips = Array.from({ length: 1200 }, (_, i) => ({
  ...clips[0],
  uuid: `c-${i}`,
  clip_name: `A001_C${String(i).padStart(4, "0")}`,
}));

describe("clip lists with more than one page", () => {
  it("shows the first page, fills in the rest with a hint, and selects across every page", async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    const request = paged(/\/clips$/, manyClips, (cursor) =>
      cursor === "1000" ? held : Promise.resolve(),
    );
    window.location.hash = "#/p/p-001/media";
    render(<App />);

    expect(await screen.findByText("Loading clips… 1000 so far")).toBeTruthy();
    expect(screen.getByText("Showing 1000 of 1000")).toBeTruthy();
    await act(async () => release());
    expect(await screen.findByText("Showing 1200 of 1200")).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Select all" }));
    expect(screen.getByText("1200 selected")).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText(/^Filter/), { target: { value: "A001_C11*" } });
    expect(screen.getByText("Showing 100 of 1200")).toBeTruthy();

    const cursors = request.mock.calls
      .map(([req]) => req)
      .filter((req) => req.path.endsWith("/clips"))
      .map((req) => [req.query?.cursor, req.query?.limit]);
    expect(cursors).toEqual([
      [undefined, 500],
      ["500", 500],
      ["1000", 500],
    ]);
    // Rendering 1200 rows twice takes over 5 s on the CI runner (it timed out on main too).
  }, 30_000);
});

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

describe("other paged lists", () => {
  it("fetches every page of a project's offloads", async () => {
    const many = Array.from({ length: 620 }, (_, i) => ({ ...offloads[0], uuid: `o-${i}` }));
    paged(/^\/offloads$/, many);
    const { result } = renderHook(() => useOffloads("p-001"), { wrapper });
    await waitFor(() => expect(result.current.data).toHaveLength(620));
  });

  it("fetches every page of an offload's plan", async () => {
    const bridge = installFakeBridge();
    bridge.api.request = vi.fn(async (req: ApiRequest) => {
      const page = Number(req.query?.page);
      return ok({
        page,
        pages: 3,
        lines: planLines.map((l) => ({ ...l, path: `${page}/${l.path}` })),
      });
    });
    const { result } = renderHook(() => useOffloadPlan("o-9"), { wrapper });
    await waitFor(() => expect(result.current.data).toHaveLength(planLines.length * 3));
    expect(result.current.data?.[0].path.startsWith("1/")).toBe(true);
    expect(result.current.data?.at(-1)?.path.startsWith("3/")).toBe(true);
  });
});
