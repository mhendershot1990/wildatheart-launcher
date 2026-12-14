import fs from "node:fs";
import path from "node:path";
import { unwrap, type ServerClient } from "./serverClient";
import type { PlanLineOut, PlanPageOut } from "./types";

// GET /offloads/{uuid}/plan?page=N → the NDJSON plan file wah-copyd's `startJob` reads
// (PlanStore: {"path", "action", "targetFolder"}). The server names the folder `target_folder`;
// the helper reads `targetFolder` (or a full `target`), so each line is translated here.

export interface PlanFileLine {
  path: string;
  action: PlanLineOut["action"];
  targetFolder?: string;
  clip?: string;
  assetType: string;
}

export function toPlanFileLine(line: PlanLineOut): PlanFileLine {
  const out: PlanFileLine = { path: line.path, action: line.action, assetType: line.asset_type };
  if (line.target_folder) out.targetFolder = line.target_folder;
  if (line.clip) out.clip = line.clip;
  return out;
}

export interface WrittenPlan {
  planPath: string;
  lines: number;
  byAction: Record<string, number>;
}

/** Every plan page in order. `pages` comes from the commit; page 1's own `pages` wins. */
export async function* planPages(
  server: ServerClient,
  offloadUuid: string,
  pages: number,
): AsyncGenerator<PlanLineOut[]> {
  let total = Math.max(pages, 1);
  for (let page = 1; page <= total; page += 1) {
    const result = await server.call("GET", `/api/v1/offloads/${offloadUuid}/plan`, {
      query: { page },
    });
    const body = unwrap<PlanPageOut>(result, `Fetching plan page ${page}`);
    if (page === 1) total = body.pages;
    yield body.lines;
  }
}

/** Downloads every plan page and writes `<dir>/<offloadUuid>.plan.ndjson` (temp file + rename). */
export async function writePlanFile(
  server: ServerClient,
  offloadUuid: string,
  dir: string,
  pages: number,
): Promise<WrittenPlan> {
  fs.mkdirSync(dir, { recursive: true });
  const planPath = path.join(dir, `${offloadUuid}.plan.ndjson`);
  const temp = `${planPath}.tmp`;
  const out = fs.openSync(temp, "w", 0o600);
  const byAction: Record<string, number> = {};
  let lines = 0;
  try {
    for await (const page of planPages(server, offloadUuid, pages)) {
      const text = page.map((l) => JSON.stringify(toPlanFileLine(l))).join("\n");
      if (text) fs.writeSync(out, `${text}\n`);
      for (const line of page) byAction[line.action] = (byAction[line.action] ?? 0) + 1;
      lines += page.length;
    }
  } catch (err) {
    fs.closeSync(out);
    fs.rmSync(temp, { force: true });
    throw err;
  }
  fs.closeSync(out);
  fs.renameSync(temp, planPath);
  return { planPath, lines, byAction };
}
