// The text filter used by every list: case-insensitive substring match, or a whole-string glob
// match when the query has `*` (any run of characters) or `?` (one character).

const GLOB_CHARS = /[*?]/;

function globToRegExp(glob: string): RegExp {
  const body = glob
    .split("")
    .map((ch) => {
      if (ch === "*") return ".*";
      if (ch === "?") return ".";
      return ch.replace(/[.+^${}()|[\]\\/]/g, "\\$&");
    })
    .join("");
  return new RegExp(`^${body}$`, "i");
}

/** Compiles `query` once; the returned test takes the strings a row can be found by. */
export function textMatcher(query: string): (haystacks: ReadonlyArray<string | null>) => boolean {
  const q = query.trim();
  if (!q) return () => true;
  if (GLOB_CHARS.test(q)) {
    const re = globToRegExp(q);
    return (hay) => hay.some((h) => h !== null && re.test(h));
  }
  const needle = q.toLowerCase();
  return (hay) => hay.some((h) => h !== null && h.toLowerCase().includes(needle));
}

/** The last path segment, so `A001_C001*` finds `A001/CLIP/A001_C001_0101AB.R3D`. */
export function basename(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}
