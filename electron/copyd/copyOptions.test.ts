// @vitest-environment node
import { describe, expect, it } from "vitest";
import { copyOptions } from "./offload";

describe("copyOptions", () => {
  it("keeps only checked copy settings", () => {
    expect(copyOptions({ hashAlgos: ["md5", "sha1"], verifyMode: "standard", x: 1 })).toEqual({
      hashAlgos: ["md5", "sha1"],
      verifyMode: "standard",
    });
    expect(copyOptions({ verifyMode: "fast", ejectSourceWhenDone: "yes" })).toEqual({});
    expect(copyOptions(undefined)).toEqual({});
  });
});
