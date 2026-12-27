import fs from "node:fs";
import path from "node:path";
import { unwrap, type ServerClient } from "./serverClient";
import type { PlanLineOut, PlanPageOut } from "./types";

// GET /copy-jobs/{uuid}/plan?page=N → the NDJSON plan file wah-copyd's `startJob` reads
// (PlanStore: {"path", "action", "targets"}). `targets` is the file's full path under each
// destination root it goes to, with or without the source's folders.

export interface PlanFileLine {
  path: string;
  action: PlanLineOut["action"];
  targets?: Record<string, string>;
  assetType?: string;
}

export function toPlanFileLine(line: PlanLineOut): PlanFileLine {
  const out: PlanFileLine = { path: line.path, action: line.action };
  if (line.action === "copy") out.targets = line.targets;
  if (line.asset_type) out.assetType = line.asset_type;
  return out;
}

export interface WrittenPlan {
  planPath: string;
  byAction: Record<string, number>;
}

/** Every plan page in order. `pages` comes from the commit; page 1's own `pages` wins. */
export async function* planPages(
  server: ServerClient,
  copyJobUuid: string,
  pages: number,
): AsyncGenerator<PlanLineOut[]> {
  let total = Math.max(pages, 1);
  for (let page = 1; page <= total; page += 1) {
    const result = await server.call("GET", `/api/v1/copy-jobs/${copyJobUuid}/plan`, {
      query: { page },
    });
    const body = unwrap<PlanPageOut>(result, `Fetching plan page ${page}`);
    if (page === 1) total = body.pages;
    yield body.lines;
  }
}

/** Downloads every plan page and writes `<dir>/<copyJobUuid>.plan.ndjson` (temp file + rename). */
export async function writePlanFile(
  server: ServerClient,
  copyJobUuid: string,
  dir: string,
  pages: number,
): Promise<WrittenPlan> {
  fs.mkdirSync(dir, { recursive: true });
  const planPath = path.join(dir, `${copyJobUuid}.plan.ndjson`);
  const temp = `${planPath}.tmp`;
  const out = fs.openSync(temp, "w", 0o600);
  const byAction: Record<string, number> = {};
  try {
    for await (const page of planPages(server, copyJobUuid, pages)) {
      const text = page.map((l) => JSON.stringify(toPlanFileLine(l))).join("\n");
      if (text) fs.writeSync(out, `${text}\n`);
      for (const line of page) byAction[line.action] = (byAction[line.action] ?? 0) + 1;
    }
  } catch (err) {
    fs.closeSync(out);
    fs.rmSync(temp, { force: true });
    throw err;
  }
  fs.closeSync(out);
  fs.renameSync(temp, planPath);
  return { planPath, byAction };
}
