import type { ResolveLocalStatus } from "../../shared/bridge";
import type { ResolveJob, Workstation } from "@/api/resolveTypes";
import { formatTime } from "./format";
import type { Tone } from "./status";

// Whether this workstation can run Resolve jobs, as a list of checks with a one-line fix each.
// Local facts come from the main process (resolve:status); the rest from the server.

export type CheckState = "ok" | "warn" | "failed" | "unknown";
export type CheckId = "installed" | "running" | "scripting" | "render_node" | "worker";

export interface ResolveCheck {
  id: CheckId;
  label: string;
  state: CheckState;
  detail: string;
  fix?: string;
}

export interface ServerFacts {
  /** This Mac on the server: null if it isn't there yet, undefined until the server answers. */
  station: Workstation | null | undefined;
  /** The newest job this workstation claimed, if any (undefined while loading). */
  lastClaim: ResolveJob | null | undefined;
}

export interface Readiness {
  checks: ResolveCheck[];
  tone: Tone;
  summary: string;
  /** Can a job be sent to this workstation's headless Resolve? `reason` says why not. */
  here: { ok: boolean; reason: string | null };
}

export const SCRIPTING_FIX =
  "In Resolve: Preferences → System → General → External scripting using: Local, then restart Resolve.";

function installed(local: ResolveLocalStatus): ResolveCheck {
  const base = { id: "installed" as const, label: "Resolve Studio installed" };
  if (!local.installed) {
    return {
      ...base,
      state: "failed",
      detail: `Not found at ${local.appPath}`,
      fix: "Install DaVinci Resolve Studio, or set where it is installed below.",
    };
  }
  const build = local.build ? ` (build ${local.build})` : "";
  return { ...base, state: "ok", detail: `Version ${local.version ?? "unknown"}${build}` };
}

function running(local: ResolveLocalStatus): ResolveCheck {
  const base = { id: "running" as const, label: "Resolve running" };
  if (!local.installed) return { ...base, state: "unknown", detail: "Not installed" };
  if (local.running) {
    return {
      ...base,
      state: "ok",
      detail: local.headless ? "Running headless (-nogui)" : "Running",
    };
  }
  return {
    ...base,
    state: "warn",
    detail: "Not running. Jobs wait in the queue until it is.",
    fix: `Open Resolve, or start it headless: "${local.appPath}/Contents/MacOS/Resolve" -nogui`,
  };
}

function scripting(local: ResolveLocalStatus): ResolveCheck {
  const base = { id: "scripting" as const, label: "External scripting" };
  const { state, mode, file } = local.scripting;
  if (state === "on")
    return { ...base, state: "ok", detail: `On (System.Scripting.Mode = ${mode})` };
  if (state === "off")
    return { ...base, state: "failed", detail: "Off (None)", fix: SCRIPTING_FIX };
  const where = file ? `${file} has System.Scripting.Mode = ${mode ?? "nothing"}` : "No config.dat";
  return { ...base, state: "unknown", detail: `Can't tell: ${where}.`, fix: SCRIPTING_FIX };
}

function renderNode({ station }: ServerFacts): ResolveCheck {
  const base = { id: "render_node" as const, label: "Can run Resolve jobs" };
  if (station === undefined)
    return { ...base, state: "unknown", detail: "The server hasn't answered yet." };
  if (station === null)
    return {
      ...base,
      state: "failed",
      detail: "The server doesn't know this Mac yet.",
      fix: "It adds itself when someone who can offload signs in here.",
    };
  if (station.is_render_node) return { ...base, state: "ok", detail: station.display_name };
  return {
    ...base,
    state: "failed",
    detail: `Turned off for ${station.display_name}.`,
    fix: "Turn on “Can run Resolve jobs” in Settings → This Mac.",
  };
}

function lastClaimText(lastClaim: ResolveJob | null | undefined): string {
  if (lastClaim === undefined) return "";
  if (lastClaim === null) return " No job has been claimed here yet.";
  const when = lastClaim.started_at ?? lastClaim.created_at;
  return ` Last job claimed here ${formatTime(when)} (${lastClaim.status.replaceAll("_", " ")}).`;
}

function worker(local: ResolveLocalStatus, facts: ServerFacts): ResolveCheck {
  const base = { id: "worker" as const, label: "Headless worker" };
  const claim = lastClaimText(facts.lastClaim);
  if (local.workerRunning) {
    return { ...base, state: "ok", detail: `wah-resolve-worker is running.${claim}` };
  }
  return {
    ...base,
    state: "warn",
    detail: `wah-resolve-worker isn't running on this Mac.${claim}`,
    fix: "Start it from server/workers/resolve: uv run wah-resolve-worker (see its README).",
  };
}

const BLOCKING: CheckId[] = ["installed", "scripting", "render_node"];

function hereReason(checks: ResolveCheck[]): string | null {
  const failed = checks.find((c) => BLOCKING.includes(c.id) && c.state === "failed");
  return failed ? `${failed.label}: ${failed.detail}` : null;
}

function headline(local: ResolveLocalStatus, checks: ResolveCheck[]): [Tone, string] {
  const state = (id: CheckId) => checks.find((c) => c.id === id)?.state;
  if (!local.installed) return ["err", "Resolve not installed"];
  if (state("scripting") === "failed") return ["err", "Resolve scripting is off"];
  if (state("render_node") === "failed") return ["err", "Resolve jobs are off here"];
  if (!local.running) return ["warn", "Resolve not running"];
  if (state("scripting") === "unknown") return ["warn", "Resolve scripting unknown"];
  return ["ok", `Resolve ${local.version ?? ""} running`.replace("  ", " ")];
}

export function readiness(local: ResolveLocalStatus, facts: ServerFacts): Readiness {
  const checks = [
    installed(local),
    running(local),
    scripting(local),
    renderNode(facts),
    worker(local, facts),
  ];
  const reason = hereReason(checks);
  const [tone, summary] = headline(local, checks);
  return { checks, tone, summary, here: { ok: reason === null, reason } };
}
