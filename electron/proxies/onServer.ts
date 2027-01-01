import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { ApiResult, ServerClient } from "../copyd/serverClient";
import { type Footage, stemOf } from "./footage";

// Where the server wants each file, and registering it there as made from its clip.

/** Worth trying again later: no server, nobody signed in, or a drive that isn't connected. */
export class NotNow extends Error {}

/** A file to make, and how far it is. */
export interface Item extends Footage {
  /** Finished, but not in its place yet. */
  made?: string;
  /** What the server holds its place for. */
  asset?: string;
  isDone?: boolean;
}

interface Place {
  folder: string;
  absolute_folder: string;
}

interface Reserved {
  files: { location: string; path: string; absolute_path: string }[];
}

export function createOnServer(server: ServerClient, type: string, home: string) {
  function check<T>(answer: ApiResult, name: string): T {
    if (answer.ok) return answer.data as T;
    const { status, error } = answer;
    if (status === 0) throw new NotNow("Can't reach the server");
    if (status === 401) throw new NotNow("Sign in to continue");
    if (status >= 500) throw new NotNow(error.message);
    throw new Error(`${name}: ${error.message}`);
  }

  const draft = ({ name, clip }: Item) => ({ type, belongs_to: home, name, made_from: [clip] });

  async function register(item: Item, asset: string, { files: [file] }: Reserved) {
    const { size } = await fs.promises.stat(file.absolute_path);
    const files = [{ location: file.location, path: file.path, size }];
    const body = { ...draft(item), id: asset, files };
    check(await server.call("POST", "/api/v2/assets", { body }), item.name);
  }

  return {
    /** The drive it goes on. */
    async driveFor(item: Item): Promise<string> {
      const answer = await server.call("POST", "/api/v2/place", { body: draft(item) });
      const place = check<Place>(answer, item.name);
      const drive = place.absolute_folder.slice(0, -place.folder.length - 1);
      if (!fs.existsSync(drive)) throw new NotNow(`Waiting for ${drive} to be connected`);
      return drive;
    },

    /** Puts a finished file in its place and registers it. `onHeld`: the place is held. */
    async file(item: Item, made: string, onHeld: (asset: string) => void): Promise<void> {
      const asset = randomUUID();
      const body = { ...draft(item), id: asset, file_names: [stemOf(item) + path.extname(made)] };
      const answer = await server.call("POST", "/api/v2/reserve", { body });
      const reserved = check<Reserved>(answer, item.name);
      const target = reserved.files[0].absolute_path;
      if (fs.existsSync(target)) {
        await server.call("DELETE", `/api/v2/assets/${asset}`);
        throw new Error(`${item.name}: there is already a file at ${target}`);
      }
      onHeld(asset);
      await fs.promises.mkdir(path.dirname(target), { recursive: true });
      await fs.promises.rename(made, target);
      await register(item, asset, reserved);
    },

    /** Ends what was interrupted: registers a file that is in its place, or gives the place back. */
    async settle(item: Item, asset: string): Promise<boolean> {
      const answer = await server.call("GET", `/api/v2/assets/${asset}`);
      const reserved = check<Reserved>(answer, item.name);
      if (fs.existsSync(reserved.files[0].absolute_path)) {
        await register(item, asset, reserved);
        return true;
      }
      check(await server.call("DELETE", `/api/v2/assets/${asset}`), item.name);
      return false;
    },
  };
}
