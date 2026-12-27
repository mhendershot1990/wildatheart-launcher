// @vitest-environment node
import { describe, expect, it } from "vitest";
import { COMMIT, REG, SCAN, STAGED, scanned, setup } from "./handlerTesting";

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
    offloads.commit.mockRejectedValueOnce(new Error("Still needed: Camera."));
    await expect(handlers["copyd:register"](REG, scanId)).rejects.toThrow(/Still needed: Camera/);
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
    await handlers["copyd:discard"](scanId);
    expect(offloads.cancel).toHaveBeenCalledWith("o-1");
    await expect(handlers["copyd:stage"](REG, scanId)).rejects.toThrow(/scan the card again/);
    await handlers["copyd:discard"](scanId); // unknown: nothing to do
  });
});

describe("copyd:start", () => {
  it("starts what was registered here, by uuid, once", async () => {
    const { handlers, offloads } = setup();
    await handlers["copyd:register"](REG, await scanned(handlers));
    await handlers["copyd:start"]("o-1");
    expect(offloads.start).toHaveBeenCalledWith(COMMIT, false); // no overwrite confirmed
    await expect(handlers["copyd:start"]("o-1")).rejects.toThrow(/register it again/);
  });
});

describe("copyd:add-jobs / copyd:withdraw", () => {
  it("withdraws only the added jobs, or the whole new offload", async () => {
    const { handlers, offloads } = setup();
    const { jobs, tags, copy_rows, exclude } = REG;
    const body = { jobs, tags, copy_rows, exclude };
    const scanId = await scanned(handlers);
    await handlers["copyd:add-jobs"]("o-1", body, scanId);
    expect(offloads.addJobs).toHaveBeenCalledWith("o-1", body);
    await handlers["copyd:withdraw"]("o-1");
    expect(offloads.withdraw).toHaveBeenLastCalledWith(COMMIT, true);
    await handlers["copyd:register"](REG, scanId); // the scan stayed
    await handlers["copyd:withdraw"]("o-1");
    expect(offloads.withdraw).toHaveBeenLastCalledWith(COMMIT, false);
  });
});

describe("copyd:retry / copyd:cancel", () => {
  it("only acts on these copy jobs in this helper", async () => {
    const { handlers, offloads } = setup({
      mine: { externalRef: "cj-1" },
      sibling: { externalRef: "cj-2" },
      other: { externalRef: "cj-9" },
    });
    await handlers["copyd:retry"]("cj-1", "mine", "NAS");
    expect(offloads.retry).toHaveBeenCalledWith("cj-1", "mine", "NAS");
    await expect(handlers["copyd:retry"]("cj-1", "sibling")).rejects.toThrow(/isn't part/);
    await handlers["copyd:cancel-job"]("cj-2", ["sibling"]);
    expect(offloads.cancelCopyJob).toHaveBeenCalledWith("cj-2", ["sibling"]);
    await expect(handlers["copyd:cancel"]("o-1", ["mine", "other"])).rejects.toThrow(/isn't part/);
    await handlers["copyd:cancel"]("o-1", ["mine", "sibling"]);
    expect(offloads.cancel).toHaveBeenCalledWith("o-1", ["mine", "sibling"]);
  });
});
