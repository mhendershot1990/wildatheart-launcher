import fs from "node:fs";
import path from "node:path";
import type { RollRequest, RollResult } from "../../shared/rolls";
import { STUDIO } from "../../shared/studio";
import type { CopydClient } from "../copyd/flowContext";
import { readManifestFiles } from "../copyd/ndjson";
import { unwrap, type ServerClient } from "../copyd/serverClient";
import type { CopydEvent, JobDetail, ManifestFile, ScanResult } from "../copyd/types";
import { clipMessages, type RollTag } from "./clips";

// One roll into the generic asset system: ask the server for the folder, copy, then send one
// message per clip. BRAW only for now (dev-docs/18 "the thin line").

interface Place {
  location: string;
  folder: string;
  absolute_folder: string;
}

export interface RollDeps {
  copyd: () => Promise<CopydClient>;
  server: ServerClient;
  onResult: (result: RollResult) => void;
}

const rollOf = (metadata: unknown) => (metadata as { roll?: RollTag } | undefined)?.roll;

function checkClips(files: ManifestFile[]): void {
  if (files.length === 0) throw new Error("There are no clips in that folder.");
  const other = files.find((f) => path.extname(f.path).toLowerCase() !== ".braw");
  if (other) throw new Error(`Only BRAW clips can be copied for now. It also has ${other.path}.`);
}

function checkTarget(place: Place, files: ManifestFile[]): void {
  const drive = place.absolute_folder.slice(0, -place.folder.length);
  if (!fs.existsSync(drive)) throw new Error(`Can't reach ${drive}. Is the drive connected?`);
  const there = files.find((f) => fs.existsSync(path.join(place.absolute_folder, f.path)));
  if (there) throw new Error(`${there.path} is already in ${place.folder}. Nothing was copied.`);
}

export function createRolls(deps: RollDeps) {
  const results = new Map<string, RollResult>();

  async function start({ source, home, fields }: RollRequest): Promise<JobDetail> {
    const copyd = await deps.copyd();
    const scan = await copyd.request<ScanResult>("scan", { source });
    const files = await readManifestFiles(scan.manifestPath);
    checkClips(files);
    const ask = { type: STUDIO.cameraFiles, belongs_to: home, fields };
    const answer = await deps.server.call("POST", "/api/v2/place", { body: ask });
    const place = unwrap<Place>(answer, "The server gave no folder");
    checkTarget(place, files);
    const roll: RollTag = { home, location: place.location, folder: place.folder, fields };
    return copyd.request<JobDetail>("startJob", {
      source,
      destinations: [place.absolute_folder],
      label: fields.roll,
      metadata: { roll },
    });
  }

  async function sendClips(jobId: string, roll: RollTag, metadata: string): Promise<number> {
    const copyd = await deps.copyd();
    const log = await copyd.request<{ transferLogPath: string }>("transferLog", { jobId });
    const files = { transferLog: log.transferLogPath, metadata };
    const messages = await clipMessages(jobId, roll, files);
    for (const body of messages) {
      unwrap(await deps.server.call("POST", "/api/v2/assets", { body }), body.name);
    }
    return messages.length;
  }

  async function send(jobId: string, roll: RollTag, metadata: string): Promise<void> {
    let result: RollResult;
    try {
      result = { jobId, clips: await sendClips(jobId, roll, metadata) };
    } catch (err) {
      result = { jobId, clips: 0, error: err instanceof Error ? err.message : String(err) };
    }
    results.set(jobId, result);
    deps.onResult(result);
  }

  return {
    start,
    results: () => [...results.values()],
    /** Reads the metadata again, which ends in `metadataReady` and so sends the clips again. */
    async sendAgain(jobId: string): Promise<void> {
      await (await deps.copyd()).request("probe", { jobId });
    },
    /** A copy is finished once its metadata has been read: then its clips are sent. */
    onEvent(event: CopydEvent): void {
      const roll = rollOf(event.metadata);
      if (event.event === "metadataReady" && roll) {
        void send(String(event.jobId), roll, String(event.metadataPath));
      }
    },
  };
}
