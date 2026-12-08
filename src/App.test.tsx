import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "./App";
import { me } from "./mock/projects";

const ROUTES: Array<[string, string]> = [
  ["#/projects", "Projects"],
  ["#/p/p-001/media", "Raw media"],
  ["#/p/p-001/proxies", "Proxies"],
  ["#/p/p-001/volumes", "Volumes"],
  ["#/p/p-001/offloads", "Offloads"],
  ["#/p/p-001/jobs", "Transcode jobs"],
  ["#/settings", "Settings"],
];

afterEach(cleanup);

describe("App", () => {
  it("shows the login screen when signed out", () => {
    render(<App />);
    expect(screen.getByRole("button", { name: "Sign in" })).toBeTruthy();
  });

  it.each(ROUTES)("renders %s", (hash, heading) => {
    window.location.hash = hash;
    render(<App initialUser={me} />);
    expect(screen.getByRole("heading", { level: 1, name: heading })).toBeTruthy();
  });
});
