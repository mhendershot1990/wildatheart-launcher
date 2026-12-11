import { randomUUID } from "node:crypto";
import type { ScanSummary } from "../../shared/copyd";
import type { CommitOut, ScanResult } from "../copyd/types";

// What the main process remembers between the wizard's steps, so the renderer only ever hands
// back opaque ids. A scan's manifestPath and counts, and a registered offload's source and
// destinations, never come from the renderer (it could name any file, or any folder to copy to).

const MAX_SCANS = 20;

interface KeptScan {
  scan: ScanResult;
  /** The folder that was scanned: becomes the offload's source_root. */
  source: string;
}

export class OffloadSessions {
  private readonly scans = new Map<string, KeptScan>();
  private readonly commits = new Map<string, CommitOut>();

  constructor(private readonly newId: () => string = randomUUID) {}

  /** Keeps a scan; returns what the renderer may see, under a fresh id. */
  keepScan(source: string, scan: ScanResult): ScanSummary {
    const scanId = this.newId();
    this.scans.set(scanId, { scan, source });
    while (this.scans.size > MAX_SCANS) this.scans.delete(this.scans.keys().next().value!);
    const summary: Record<string, unknown> = { ...scan, scanId };
    delete summary.manifestPath;
    return summary as ScanSummary;
  }

  /** The kept scan (single use: registering consumes it). */
  takeScan(scanId: unknown): KeptScan {
    const kept = typeof scanId === "string" ? this.scans.get(scanId) : undefined;
    if (!kept) throw new Error("That scan is no longer available: scan the card again.");
    this.scans.delete(scanId as string);
    return kept;
  }

  keepCommit(commit: CommitOut): void {
    this.commits.set(commit.offload.uuid, commit);
  }

  commit(offloadUuid: string): CommitOut | undefined {
    return this.commits.get(offloadUuid);
  }

  forget(offloadUuid: string): void {
    this.commits.delete(offloadUuid);
  }
}
