import fs from "node:fs";
import path from "node:path";
import type { ServerCopy, SourceFolders } from "../../shared/copies";
import type { CopydClient } from "../copyd/types";
import type { ServerClient } from "../copyd/serverClient";
import type { JobDetail } from "../../shared/copyd";
import type { ScanResult } from "../copyd/types";
import { checkTarget, realFolder } from "./checks";
import type { ServerTag } from "./clips";
import type { CopyPlan } from "./copies";

// Copying where the server says (dev-docs/19 Server Management). What the types and fields mean
// is the server's business: they are passed on as they are.

export interface ServerCopiesDeps {
  copyd: () => Promise<CopydClient>;
  server: ServerClient;
  serverUrl: () => string;
  startAll: (plans: CopyPlan[], onStarted: (jobId: string) => void) => Promise<JobDetail[]>;
  /** A copy whose clips are to be registered has started. */
  onStarted: (jobId: string) => void;
}

interface Place {
  location: string;
  folder: string;
  absolute_folder: string;
}

export function createServerCopies(deps: ServerCopiesDeps) {
  async function askPlace({ type, home, pathName, location, fields }: ServerCopy): Promise<Place> {
    const body = { type, belongs_to: home, path_name: pathName, location, fields };
    const answer = await deps.server.call("POST", "/api/v2/place", { body });
    if (answer.ok) return answer.data as Place;
    const { code, message } = answer.error;
    if (code === "network_error") throw new Error("Can't reach the server.");
    const fix = code === "root_not_mounted" ? " Choose its folder in Settings, This Mac." : "";
    throw new Error(message + fix);
  }

  /** The place for one folder, with a folder of its own. */
  async function findPlace(ask: ServerCopy): Promise<Place> {
    const place = await askPlace(ask);
    const drive = place.absolute_folder.slice(0, -place.folder.length);
    if (!fs.existsSync(drive)) throw new Error(`Can't reach ${drive}. Is the drive connected?`);
    if (!ask.keepsName) return place;
    const name = path.basename(ask.source);
    return {
      location: place.location,
      folder: `${place.folder}/${name}`,
      absolute_folder: `${place.absolute_folder}/${name}`,
    };
  }

  async function plan(ask: ServerCopy): Promise<CopyPlan> {
    const source = realFolder(ask.source);
    const { location, folder, absolute_folder: target } = await findPlace(ask);
    checkTarget(target, source);
    const { type, home, pathName, fields, proxies } = ask;
    const where = { home, pathName, location, folder };
    const server: ServerTag = { serverUrl: deps.serverUrl(), type, fields, ...where };
    if (proxies) server.proxies = { ...proxies };
    return { source, targets: [target], label: path.basename(source), metadata: { server } };
  }

  async function looksLikeCard(source: string): Promise<boolean> {
    const scan = await (await deps.copyd()).request<ScanResult>("scan", { source });
    fs.rmSync(scan.manifestPath, { force: true });
    return scan.isCameraCard;
  }

  /** The copy tool also calls a shuttle with cards on it a card. */
  async function isOneCard(source: string, folders: string[]): Promise<boolean> {
    if (!(await looksLikeCard(source))) return false;
    if (folders.length < 2) return true;
    for (const folder of folders) if (await looksLikeCard(folder)) return false;
    return true;
  }

  return {
    async folders(source: string): Promise<SourceFolders> {
      const entries = fs
        .readdirSync(source, { withFileTypes: true })
        .filter((entry) => !entry.name.startsWith("."));
      const folders = entries.filter((e) => e.isDirectory()).map((e) => path.join(source, e.name));
      return {
        isCard: await isOneCard(source, folders),
        folders: folders.sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
        looseFiles: entries.length - folders.length,
      };
    },
    /** Where a folder would go. */
    target: async (ask: ServerCopy): Promise<string> => (await findPlace(ask)).absolute_folder,
    async startOnServer(asks: ServerCopy[]): Promise<JobDetail[]> {
      const plans: CopyPlan[] = [];
      for (const ask of asks) plans.push(await plan(ask));
      return deps.startAll(plans, deps.onStarted);
    },
  };
}
