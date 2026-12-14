import fs from "node:fs/promises";
import path from "node:path";
import type { NestedSource } from "../../shared/copyd";

// Is the scanned source just a wrapper around one folder? A card copied to disk is often picked
// one level too high (`…/ocn/C004R25P` holding only `C004R25P/`); Camera card mode keeps the card
// structure under the roll folder, so the files would land at `…/C004R25P/C004R25P/…`.
// Read from the folder the main process scanned, never from a renderer path.

/**
 * Hidden entries don't count: Finder/Spotlight litter (.DS_Store, ._*, .Spotlight-V100,
 * .fseventsd, .Trashes) and anything else starting with "." — wah-copyd skips hidden files too.
 */
export const isJunk = (name: string): boolean => name.startsWith(".");

/** The source's only folder, when it holds one folder and nothing else; null otherwise. */
export async function nestedSource(source: string): Promise<NestedSource | null> {
  let entries;
  try {
    entries = await fs.readdir(source, { withFileTypes: true });
  } catch {
    return null; // gone or unreadable: the scan itself reports that
  }
  const visible = entries.filter((e) => !isJunk(e.name));
  if (visible.length !== 1 || !visible[0].isDirectory()) return null;
  const inner = visible[0].name;
  const outer = path.basename(path.resolve(source));
  const fold = (name: string) => name.normalize("NFC").toLowerCase();
  return { inner, sameName: fold(inner) === fold(outer) };
}
