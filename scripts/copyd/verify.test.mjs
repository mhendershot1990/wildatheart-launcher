// @vitest-environment node
import crypto from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { checkBundle } from "./beforePack.mjs";
import { verifyZip } from "./install.mjs";
import {
  checkReleaseJson,
  checkZipEntries,
  parsePin,
  parseShaLine,
  verifyBinaries,
  verifyChecksum,
} from "./verify.mjs";

const UNIVERSAL = "x86_64 arm64\n";
const sha = (text) => crypto.createHash("sha256").update(text).digest("hex");

/** A fake fs holding `files`: {path: {data?, mode?}}. mode 0o644 = not executable. */
function fakeFs(files) {
  return {
    constants: { X_OK: 1 },
    existsSync: (p) => p in files,
    accessSync: (p) => {
      if (!(p in files) || ((files[p].mode ?? 0o755) & 0o111) === 0) throw new Error("EACCES");
    },
    statSync: () => ({ isFile: () => true }),
    readFileSync: (p, enc) => {
      if (!(p in files)) throw new Error(`ENOENT ${p}`);
      return enc ? String(files[p].data) : Buffer.from(files[p].data);
    },
  };
}

function lipo(archs) {
  return vi.fn((cmd, args) => {
    expect(cmd).toBe("lipo");
    return archs[args[1]] ?? UNIVERSAL;
  });
}

const PIN_JSON = {
  repository: "owner/wildatheart-copyd",
  version: "0.1.0",
  sha256: sha("zip bytes"),
};

describe("parsePin", () => {
  it("accepts an exact pin", () => {
    expect(parsePin(JSON.stringify(PIN_JSON))).toEqual(PIN_JSON);
  });
  it.each([
    [{ ...PIN_JSON, version: "^0.1.0" }, "exact X.Y.Z"],
    [{ ...PIN_JSON, version: "latest" }, "exact X.Y.Z"],
    [{ ...PIN_JSON, sha256: "abc" }, "64 lowercase hex"],
    [{ ...PIN_JSON, repository: "nope" }, "owner/name"],
  ])("rejects %j", (pin, message) => {
    expect(() => parsePin(JSON.stringify(pin))).toThrow(message);
  });
});

describe("checksums", () => {
  const name = "wah-copyd-0.1.0.zip";
  const good = sha("zip bytes");

  it("passes when the zip matches the pin and the .sha256 asset", () => {
    const assetSha = parseShaLine(`${good}  ${name}\n`, name);
    expect(() => verifyChecksum({ name, actual: good, pinned: good, assetSha })).not.toThrow();
  });

  it("fails on a zip that doesn't match the pin", () => {
    expect(() =>
      verifyChecksum({ name, actual: sha("tampered"), pinned: good, assetSha: good }),
    ).toThrow("does not match copyd-version.json");
  });

  it("fails when the pin matches but the release's .sha256 asset disagrees", () => {
    expect(() =>
      verifyChecksum({ name, actual: good, pinned: good, assetSha: sha("other") }),
    ).toThrow("does not match the release's .sha256 asset");
  });

  it("rejects a .sha256 file for another name or in another format", () => {
    expect(() => parseShaLine(`${good}  wah-copyd-0.2.0.zip`, name)).toThrow("is for");
    expect(() => parseShaLine("garbage", name)).toThrow("is not");
  });

  it("verifyZip reads the zip and its sibling .sha256 through fs", () => {
    const fs = fakeFs({
      [`/d/${name}`]: { data: "zip bytes" },
      [`/d/${name}.sha256`]: { data: `${sha("evil")}  ${name}\n` },
    });
    expect(() => verifyZip(PIN_JSON, `/d/${name}`, `/d/${name}.sha256`, { fs })).toThrow(
      ".sha256 asset",
    );
  });

  it("verifyZip requires the .sha256 asset for downloads", () => {
    const fs = fakeFs({ [`/d/${name}`]: { data: "zip bytes" } });
    expect(() => verifyZip(PIN_JSON, `/d/${name}`, `/d/${name}.sha256`, { fs })).toThrow("missing");
  });

  it("verifyZip refuses a zip of another version", () => {
    const fs = fakeFs({ "/d/wah-copyd-0.2.0.zip": { data: "zip bytes" } });
    expect(() => verifyZip(PIN_JSON, "/d/wah-copyd-0.2.0.zip", "/d/x.sha256", { fs })).toThrow(
      "pinned version",
    );
  });
});

describe("zip contents", () => {
  const ok = ["bin/", "bin/wah-copyd", "bin/ffprobe", "licenses/x", "release.json"];

  it("accepts the release layout", () => {
    expect(() => checkZipEntries(ok)).not.toThrow();
  });
  it("rejects path traversal", () => {
    expect(() => checkZipEntries([...ok, "../evil"])).toThrow("escapes");
    expect(() => checkZipEntries([...ok, "/etc/passwd"])).toThrow("escapes");
  });
  it("rejects a zip without a binary", () => {
    expect(() => checkZipEntries(ok.filter((e) => e !== "bin/ffprobe"))).toThrow("bin/ffprobe");
  });
  it("checks release.json's version", () => {
    expect(() => checkReleaseJson('{"version":"0.2.0"}', "0.1.0")).toThrow("0.2.0");
  });
});

describe("verifyBinaries", () => {
  const both = { "/b/wah-copyd": {}, "/b/ffprobe": {} };

  it("passes two executable universal binaries", () => {
    const exec = lipo({});
    expect(() => verifyBinaries("/b", { exec, fs: fakeFs(both) })).not.toThrow();
    expect(exec).toHaveBeenCalledWith("lipo", ["-archs", "/b/ffprobe"]);
  });

  it("fails on a missing binary", () => {
    const fs = fakeFs({ "/b/wah-copyd": {} });
    expect(() => verifyBinaries("/b", { exec: lipo({}), fs })).toThrow("/b/ffprobe is missing");
  });

  it("fails on a non-executable binary", () => {
    const fs = fakeFs({ ...both, "/b/wah-copyd": { mode: 0o644 } });
    expect(() => verifyBinaries("/b", { exec: lipo({}), fs })).toThrow("not an executable");
  });

  it("fails on a single-arch binary", () => {
    const exec = lipo({ "/b/ffprobe": "arm64\n" });
    expect(() => verifyBinaries("/b", { exec, fs: fakeFs(both) })).toThrow(
      "/b/ffprobe is not universal",
    );
  });

  it("fails when lipo can't read the file", () => {
    const exec = vi.fn(() => {
      throw new Error("not a Mach-O file");
    });
    expect(() => verifyBinaries("/b", { exec, fs: fakeFs(both) })).toThrow("not a Mach-O");
  });
});

describe("beforePack guard", () => {
  it("fails a package build without the helper", () => {
    expect(() => checkBundle("/b", { env: {}, exec: lipo({}), fs: fakeFs({}) })).toThrow(
      "fetch-copyd",
    );
  });

  it("only warns with WAH_ALLOW_MISSING_COPYD=1", () => {
    const env = { WAH_ALLOW_MISSING_COPYD: "1" };
    expect(checkBundle("/b", { env, exec: lipo({}), fs: fakeFs({}) })).toMatch(/WITHOUT/);
  });

  it("still fails on a broken binary with WAH_ALLOW_MISSING_COPYD=1", () => {
    const env = { WAH_ALLOW_MISSING_COPYD: "1" };
    const fs = fakeFs({ "/b/wah-copyd": {}, "/b/ffprobe": {} });
    const exec = lipo({ "/b/wah-copyd": "x86_64" });
    expect(() => checkBundle("/b", { env, exec, fs })).toThrow("not universal");
  });

  it("passes with both binaries", () => {
    const fs = fakeFs({ "/b/wah-copyd": {}, "/b/ffprobe": {} });
    expect(checkBundle("/b", { env: {}, exec: lipo({}), fs })).toBeNull();
  });
});
