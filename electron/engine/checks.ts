import path from "node:path";
import type { StartOptions, TargetCheck } from "../../shared/copyd";
import type { CopydService } from "../copyd/service";
import type { CommitOut } from "../copyd/types";
import { checkOffload } from "./offloadCheck";
import type { OffloadSessions } from "./sessions";
import { nestedSource } from "./sourceShape";
import { existingCount } from "./targetCheck";

// The wizard's two safety checks, run on main-held state only: the shape of the scanned source
// (a card picked one level too high) and the planned targets that already exist on disk.

type Svc = () => Promise<CopydService>;

/** Scan a folder and keep it, with whether it's just a wrapper around one folder. */
export async function scanAndKeep(svc: Svc, sessions: OffloadSessions, source: string) {
  const scan = await (await svc()).offloads.scan(source);
  return sessions.keepScan(source, scan, await nestedSource(source));
}

/** "Use the inner folder instead": scan the kept scan's only folder, forget the outer scan. */
export async function scanInner(svc: Svc, sessions: OffloadSessions, scanId: unknown) {
  const kept = sessions.scan(scanId);
  if (!kept.nested) throw new Error("That source doesn't hold a single folder.");
  const summary = await scanAndKeep(svc, sessions, path.join(kept.source, kept.nested.inner));
  sessions.dropScan(scanId);
  if (kept.staged) await (await svc()).offloads.cancel(kept.staged.offload.uuid);
  return summary;
}

async function runCheck(svc: Svc, sessions: OffloadSessions, commit: CommitOut) {
  const uuid = commit.offload.uuid;
  const check = await checkOffload({
    commit,
    pages: (await svc()).offloads.planPages(commit),
    manifestPath: sessions.scanOf(uuid)?.scan.manifestPath,
  });
  const kept = sessions.kept(uuid);
  if (kept) kept.check = check;
  return check;
}

/** `copyd:check-targets`: only for an offload this wizard registered (and hasn't started). */
export async function checkKept(svc: Svc, sessions: OffloadSessions, offloadUuid: unknown) {
  const kept = typeof offloadUuid === "string" ? sessions.kept(offloadUuid) : undefined;
  if (!kept) throw new Error("That offload isn't waiting to start here: register it again.");
  return runCheck(svc, sessions, kept.commit);
}

function refusal(check: TargetCheck): Error {
  const where = check.destinations
    .filter((d) => d.identical + d.different > 0)
    .map((d) => d.label)
    .join(", ");
  return new Error(
    `${existingCount(check)} planned files already exist on ${where}. Starting would replace ` +
      "them: review them and confirm the overwrite, or exclude them.",
  );
}

/**
 * Never overwrite silently. wah-copyd itself refuses existing targets unless the job is started
 * with `overwrite`; this check turns that into a decision the user sees before anything copies.
 * Without the user's confirmation the targets are looked up again now and any existing one stops
 * the start; a confirmation counts only after the user was shown a check. Returns whether the
 * start may pass `overwrite` on to wah-copyd.
 */
export async function requireConfirmed(
  svc: Svc,
  sessions: OffloadSessions,
  commit: CommitOut,
  options: unknown,
): Promise<boolean> {
  const overwrite = (options as StartOptions | undefined)?.overwrite === true;
  const kept = sessions.kept(commit.offload.uuid);
  if (overwrite) {
    // Only the wizard that registered this offload, and showed its check, can confirm an overwrite.
    if (!kept?.check) throw new Error("Check the destinations before overwriting.");
    return true;
  }
  const check = await runCheck(svc, sessions, commit);
  if (existingCount(check) > 0) throw refusal(check);
  return false;
}
