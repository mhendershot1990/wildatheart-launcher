// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { checkServerUrl, onServerUrlChange } from "./serverUrl";

describe("checkServerUrl", () => {
  it("requires https, except plain http to this Mac", () => {
    expect(checkServerUrl(" https://wah-db.local/ ")).toBe("https://wah-db.local");
    expect(checkServerUrl("http://127.0.0.1:8000")).toBe("http://127.0.0.1:8000");
    expect(checkServerUrl("http://localhost:8000/")).toBe("http://localhost:8000");
    expect(() => checkServerUrl("http://wah-db.local")).toThrow(/https/);
    expect(() => checkServerUrl("http://127.0.0.1.evil.com")).toThrow(/https/);
    expect(() => checkServerUrl("ftp://127.0.0.1")).toThrow(/https/);
    expect(() => checkServerUrl("wah-db.local")).toThrow(/not a URL/);
  });
});

describe("onServerUrlChange", () => {
  const effects = () => ({
    clearSession: vi.fn(),
    clearAgentKey: vi.fn(),
    stopEvents: vi.fn(),
    pauseSender: vi.fn(),
  });

  it("signs out, forgets the agent key and holds the sender when the server changes", () => {
    const e = effects();
    expect(onServerUrlChange("https://a.local", "https://b.local", e)).toBe(true);
    for (const fn of Object.values(e)) expect(fn).toHaveBeenCalledOnce();
  });

  it("does nothing when it doesn't", () => {
    const e = effects();
    expect(onServerUrlChange("https://a.local", "https://a.local", e)).toBe(false);
    for (const fn of Object.values(e)) expect(fn).not.toHaveBeenCalled();
  });
});
