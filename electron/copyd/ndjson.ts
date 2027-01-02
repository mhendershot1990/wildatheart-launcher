import fs from "node:fs";
import readline from "node:readline";
import type { JsonObject } from "../../shared/copyd";

// wah-copyd's logs can hold 250k lines, so they're read line by line, never loaded whole.

export async function* readNdjson(file: string): AsyncGenerator<JsonObject> {
  const input = fs.createReadStream(file, { encoding: "utf8" });
  const lines = readline.createInterface({ input, crlfDelay: Infinity });
  let number = 0;
  for await (const line of lines) {
    number += 1;
    if (!line.trim()) continue;
    try {
      yield JSON.parse(line) as JsonObject;
    } catch {
      throw new Error(`${file} line ${number} is not valid JSON`);
    }
  }
}
