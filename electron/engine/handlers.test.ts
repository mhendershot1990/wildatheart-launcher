// @vitest-environment node
import { describe, expect, it } from "vitest";
import { COMMIT, OFFLOAD, REG, SCAN, STAGED, scanned, setup } from "./handlerTesting";

// The offload handlers keep scans and registrations in the main process: the renderer passes
// ids, never paths or counts it could have made up.

describe("copyd:register", () => {
  it("registers the kept scan, with the scanned folder as source, once", async () => {
    const { handlers, offloads } = setup();
    const scanId = await scanned(handlers);
    await handlers["copyd:register"](REG, scanId);
    expect(offloads.stage).toHaveBeenCalledWith(
      expect.objectContaining({ source_root: "/Volumes/A001" }),
      SCAN,
    );
    expect(offloads.commit).toHaveBeenCalledWith(STAGED, SCAN);
    // The scan stays until the copy starts: registering again (after withdrawing) stages afresh.
    await handlers["copyd:register"](REG, scanId);
    expect(offloads.stage).toHaveBeenCalledTimes(2);
    await handlers["copyd:start"]("o-1");
    await expect(handlers["copyd:register"](REG, scanId)).rejects.toThrow(/scan the card again/);
  });

  it("keeps a refused offload staged, so trying again only PATCHes and commits", async () => {
    const { handlers, offloads } = setup();
    const scanId = await scanned(handlers);
    offloads.commit.mockRejectedValueOnce(
      new Error("The project's folder rules still need: Camera."),
    );
    await expect(handlers["copyd:register"](REG, scanId)).rejects.toThrow(/still need: Camera/);
    await handlers["copyd:register"]({ ...REG, camera_uuid: "c-1" }, scanId);
    expect(offloads.stage).toHaveBeenCalledTimes(1);
    expect(offloads.commitStaged).toHaveBeenCalledWith(
      STAGED,
      expect.objectContaining({ camera_uuid: "c-1", source_root: "/Volumes/A001" }),
      SCAN,
    );
  });

  it("refuses a made-up scan (no manifest path or counts from the renderer)", async () => {
    const { handlers, offloads } = setup();
    const forged = { ...SCAN, manifestPath: "/Users/x/.ssh/id_ed25519" };
    await expect(handlers["copyd:register"](REG, forged)).rejects.toThrow(/scan the card again/);
    await expect(handlers["copyd:register"](REG, "nope")).rejects.toThrow(/scan the card again/);
    await expect(handlers["copyd:manifest"](forged)).rejects.toThrow(/scan the card again/);
    expect(offloads.stage).not.toHaveBeenCalled();
  });
});

describe("copyd:stage / copyd:discard", () => {
  it("stages once per scan and cancels it on discard", async () => {
    const { handlers, offloads } = setup();
    const scanId = await scanned(handlers);
    expect(await handlers["copyd:stage"](REG, scanId)).toBe(STAGED.offload);
    await handlers["copyd:stage"](REG, scanId);
    expect(offloads.stage).toHaveBeenCalledTimes(1);
    await handlers["copyd:discard"](scanId, true);
    expect(offloads.cancel).toHaveBeenCalledWith("o-1");
    // The scan stayed: it can be staged again, and discarding it for good forgets it.
    await handlers["copyd:stage"](REG, scanId);
    expect(offloads.stage).toHaveBeenCalledTimes(2);
    await handlers["copyd:discard"](scanId);
    expect(offloads.cancel).toHaveBeenCalledTimes(2);
    await expect(handlers["copyd:stage"](REG, scanId)).rejects.toThrow(/scan the card again/);
    await handlers["copyd:discard"](scanId); // unknown: nothing to do
  });
});

describe("copyd:start", () => {
  it("starts the commit kept at registration, by uuid", async () => {
    const { handlers, offloads, getOffload } = setup();
    const { scanId } = (await handlers["copyd:scan"]("/Volumes/A001")) as { scanId: string };
    await handlers["copyd:register"](REG, scanId);
    await handlers["copyd:start"]("o-1", { verifyMode: "paranoid", source: "/etc" });
    expect(offloads.start).toHaveBeenCalledWith(
      COMMIT,
      { verifyMode: "paranoid", source: "/etc" },
      false, // no overwrite confirmed
    );
    expect(getOffload).not.toHaveBeenCalled();
  });

  it("falls back to the server's record, only for a pending offload", async () => {
    const { handlers, offloads, getOffload } = setup();
    await handlers["copyd:start"]("o-2");
    expect(offloads.start.mock.calls[0][0].offload).toMatchObject({
      uuid: "o-2",
      source_root: "/Volumes/A001",
    });
    getOffload.mockResolvedValueOnce({ ...OFFLOAD, uuid: "o-3", status: "copying" });
    await expect(handlers["copyd:start"]("o-3")).rejects.toThrow(/only a registered/);
  });
});

describe("copyd:retry / copyd:cancel", () => {
  it("only acts on this offload's jobs in this helper", async () => {
    const { handlers, offloads } = setup({
      mine: { externalRef: "o-1" },
      other: { externalRef: "o-9" },
    });
    await handlers["copyd:retry"]("o-1", "mine", "NAS");
    expect(offloads.retry).toHaveBeenCalledWith("o-1", "mine", "NAS");
    await expect(handlers["copyd:retry"]("o-1", "other")).rejects.toThrow(
      /isn't part of this offload/,
    );
    await expect(handlers["copyd:cancel"]("o-1", ["mine", "other"])).rejects.toThrow(/isn't part/);
    await handlers["copyd:cancel"]("o-1", ["mine"]);
    expect(offloads.cancel).toHaveBeenCalledWith("o-1", ["mine"]);
  });
});
