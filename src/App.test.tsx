import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { App } from "./App";
import { installFakeBridge } from "./test/fakeBridge";
import { session } from "./test/fixtures";

afterEach(cleanup);

it("opens on Copy, and signing in comes back to it", async () => {
  const bridge = installFakeBridge(null);
  window.location.hash = "#/";
  render(<App />);
  expect(await screen.findByText("Choose a card or folder…")).toBeTruthy();
  fireEvent.click(await screen.findByRole("link", { name: "Sign in" }));
  fireEvent.change(await screen.findByLabelText("Username"), { target: { value: "dit.sam" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  expect(await screen.findByText("Sam Rivera")).toBeTruthy();
  expect(screen.getByText("Choose a card or folder…")).toBeTruthy();
  expect(bridge.auth.login).toHaveBeenCalledWith("dit.sam", "secret");
});

it("asks for a new password first when the server wants one", async () => {
  const bridge = installFakeBridge(session);
  const answer = bridge.api.request;
  bridge.api.request = async (req) =>
    req.path === "/me"
      ? { ok: true, status: 200, data: { must_change_password: true } }
      : answer(req);
  render(<App />);
  expect(await screen.findByText("Choose a new password")).toBeTruthy();
});
