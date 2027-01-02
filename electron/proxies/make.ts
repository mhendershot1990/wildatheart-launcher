import fs from "node:fs";
import path from "node:path";
import type { ProxyChoice } from "../../shared/proxies";
import type { ServerClient } from "../copyd/serverClient";
import { toRenderClip } from "./footage";
import { createOnServer, type Item, NotNow } from "./onServer";
import type { renderInResolve } from "./resolve";

// Makes and registers what is missing of one copy. What is done is saved after every step, so it
// can be interrupted anywhere.

export interface MakeJob {
  jobId: string;
  home: string;
  choice: ProxyChoice;
  items: Item[];
}

export interface MakeDeps {
  server: ServerClient;
  render: typeof renderInResolve;
  save: () => void;
  onProgress: (made: number, total: number) => void;
  signal: AbortSignal;
}

const hasFile = ({ made }: Item) => made !== undefined && fs.existsSync(made);

function checkFootage(items: Item[]): void {
  for (const { file, frames } of items) {
    const seen = frames ? path.dirname(file) : file;
    if (!fs.existsSync(seen)) throw new NotNow(`Can't find ${seen}. Is the drive connected?`);
  }
}

function removeIfEmpty(folder: string): void {
  if (fs.existsSync(folder) && fs.readdirSync(folder).length === 0) fs.rmdirSync(folder);
}

/** Why some couldn't be made; empty when everything is done. */
export async function makeMissing(job: MakeJob, deps: MakeDeps): Promise<string[]> {
  const { jobId, home, choice, items } = job;
  const { server, render, save, onProgress, signal } = deps;
  const onServer = createOnServer(server, choice.type, home);

  async function settleHeld(): Promise<void> {
    for (const item of items.filter((i) => i.asset && !i.isDone)) {
      item.isDone = await onServer.settle(item, item.asset!);
      if (!item.isDone) delete item.asset;
      save();
    }
  }

  async function fileMade(): Promise<void> {
    for (const item of items.filter((i) => !i.isDone && hasFile(i))) {
      await onServer.file(item, item.made!, (asset) => {
        item.asset = asset;
        save();
      });
      item.isDone = true;
      save();
    }
  }

  async function renderInto(folder: string, missing: Item[]): Promise<string[]> {
    fs.rmSync(folder, { recursive: true, force: true });
    const clips = missing.map((item, i) => toRenderClip(item, path.join(folder, String(i + 1))));
    for (const clip of clips) fs.mkdirSync(clip.folder, { recursive: true });
    const ask = { preset: choice.preset, project: choice.project, clips };
    onProgress(0, missing.length);
    const results = await render(ask, (made) => onProgress(made, missing.length), signal);
    const problems: string[] = [];
    results.forEach((result, i) => {
      if ("problem" in result) problems.push(`${missing[i].name}: ${result.problem}`);
      else if (result.file) missing[i].made = result.file;
      else missing[i].isDone = true;
    });
    save();
    return problems;
  }

  await settleHeld();
  await fileMade();
  const missing = items.filter((item) => !item.isDone);
  if (missing.length === 0) return [];
  checkFootage(missing);
  // On the drive they go to, so moving them there takes no time.
  const folder = path.join(await onServer.driveFor(missing[0]), "_rendering", jobId);
  try {
    const problems = await renderInto(folder, missing);
    await fileMade();
    return problems;
  } finally {
    // Files that couldn't be registered yet stay for the next time.
    if (!items.some((item) => !item.isDone && hasFile(item)))
      fs.rmSync(folder, { recursive: true, force: true });
    removeIfEmpty(path.dirname(folder)); // before a new try makes it again
  }
}
