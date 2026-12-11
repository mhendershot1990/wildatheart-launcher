import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ApiRequest } from "../../../shared/bridge";
import { App } from "@/App";
import { ScreenErrorBoundary } from "@/components/ui/ScreenErrorBoundary";
import { installFakeBridge } from "@/test/fakeBridge";
import { clips } from "@/test/fixtures/media";

afterEach(cleanup);

// The server's clip list rows have no `bytes`, `copies` or `proxies` (only GET /clips/{uuid}
// has files and proxies). A real offload of 188 clips blanked the window on these screens.
const serverRows = clips.map((clip) => {
  const row = { ...clip };
  delete row.bytes;
  delete row.copies;
  delete row.proxies;
  return row;
});

function withServerClipRows() {
  const bridge = installFakeBridge();
  const fake = bridge.api.request;
  bridge.api.request = vi.fn(async (req: ApiRequest) =>
    /^\/projects\/[^/]+\/clips$/.test(req.path)
      ? { ok: true as const, status: 200, data: { items: serverRows, next_cursor: null } }
      : fake(req),
  );
}

describe("screens with the server's clip list rows", () => {
  it.each([
    ["media", "Raw media"],
    ["proxies", "Proxies"],
  ])("renders %s", async (page, heading) => {
    withServerClipRows();
    window.location.hash = `#/p/p-001/${page}`;
    render(<App />);
    expect(await screen.findByRole("heading", { level: 1, name: heading })).toBeTruthy();
    expect(await screen.findByText(serverRows[0].clip_name)).toBeTruthy();
    expect(screen.queryByText("This screen hit an error")).toBeNull();
  });
});

describe("ScreenErrorBoundary", () => {
  it("shows the error instead of a blank window", () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const Boom = () => {
      throw new Error("bad row");
    };
    render(
      <ScreenErrorBoundary>
        <Boom />
      </ScreenErrorBoundary>,
    );
    expect(screen.getByText("This screen hit an error")).toBeTruthy();
    expect(screen.getByText("bad row")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reload" })).toBeTruthy();
    quiet.mockRestore();
  });
});
