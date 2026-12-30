import type { ProjectField } from "@/api/types";

// The project code fills itself in: from the studio's code template when there is one (the
// server suggests it), else from the answers and the name, e.g. WAHR-Spring-Retreat.

const MAX = 32;
const CODE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/;

/** "Men's Retreat" → "Mens-Retreat". */
export const slug = (text: string): string =>
  text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f'’]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

/** Cut to `max` at a dash, so no word is left half there. */
function shorten(code: string, max: number): string {
  if (code.length <= max) return code;
  const cut = code.slice(0, max + 1).lastIndexOf("-");
  return code.slice(0, cut > 0 ? cut : max);
}

/** A code no project has yet, from the required answers (dates left out) and the name. */
export function codeFromAnswers(
  fields: ProjectField[],
  answers: Record<string, string | number>,
  name: string,
  used: string[],
): string {
  const required = fields.filter((f) => f.required);
  if (!slug(name) || required.some((f) => answers[f.key] === undefined)) return "";
  const parts = required.filter((f) => f.field_type !== "date").map((f) => answers[f.key]);
  const base = shorten(slug([...parts, name].join("-")), MAX);
  const taken = new Set(used.map((code) => code.toLowerCase()));
  let code = base;
  for (let n = 2; base && taken.has(code.toLowerCase()); n++) {
    code = `${shorten(base, MAX - `-${n}`.length)}-${n}`;
  }
  return code;
}

export const codeProblem = (code: string): string | null =>
  CODE.test(code)
    ? null
    : "Use up to 32 letters, numbers, - and _, starting with a letter or number.";
