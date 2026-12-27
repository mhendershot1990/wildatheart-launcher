// Compile-time only: fails `npm run typecheck` when shared/copyd.ts (what the renderer sees)
// drifts from the main-process types it copies. Nothing here runs.
import type * as Shared from "../shared/copyd";
import type { StartedOffload } from "./copyd/offload";
import type { CopydStatus } from "./copyd/service";
import type * as Main from "./copyd/types";
import type { SwapDecision } from "./updater/swapGuard";
import type { UpdaterStatus } from "./updater/updater";

type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
type Assert<T extends true> = T;

export type CopydTypesInSync = [
  Assert<Same<Shared.ScanResult, Main.ScanResult>>,
  Assert<Same<Shared.JobDetail["state"], Main.JobDetail["state"]>>,
  Assert<Same<Omit<Shared.JobDetail, "plan">, Omit<Main.JobDetail, "plan">>>,
  Assert<Same<Shared.OffloadRegistration, Main.OffloadRegistration>>,
  Assert<Same<Shared.JobsAdded, Main.JobsAdded>>,
  Assert<Same<Shared.CopyJob, Main.CopyJob>>,
  Assert<Same<Shared.StartedOffload, StartedOffload>>,
  Assert<Same<Shared.ManifestFile, Main.ManifestFile>>,
  Assert<Same<Shared.RegisteredOffload, Main.OffloadOut>>,
  Assert<Same<Shared.CommitOut["files_by_plan_state"], Main.CommitOut["files_by_plan_state"]>>,
  Assert<Same<Shared.RegisteredDestination, Main.OffloadDestinationOut>>,
  Assert<Same<Shared.SenderStatus, CopydStatus["sender"]>>,
  Assert<Same<Shared.UpdaterStatus, UpdaterStatus>>,
  Assert<Same<Shared.SwapDecision, SwapDecision>>,
  // The main-process status must fit the shared one (which adds "unavailable" and `error`).
  Assert<CopydStatus extends Shared.CopydStatus ? true : false>,
];
