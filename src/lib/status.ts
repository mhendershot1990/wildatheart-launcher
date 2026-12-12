// Maps every server status (dev-docs/02-data-model.md lifecycles) to a display tone and label.

export type Tone = "ok" | "warn" | "err" | "info" | "idle" | "accent";

const TONES: Record<string, Tone> = {
  // roll / clip / media file
  registered: "idle",
  offloading: "info",
  copying: "info",
  partial: "warn",
  secured: "ok",
  has_issues: "err",
  missing: "err",
  // offload
  registering: "idle",
  pending: "idle",
  suspended: "warn",
  not_started: "warn",
  queued: "idle",
  stalled: "warn",
  reconciling: "info",
  completed: "ok",
  completed_with_warnings: "warn",
  failed: "err",
  canceled: "idle",
  // Resolve jobs and their items; rendered outputs (project assets)
  claimed: "info",
  completed_with_errors: "warn",
  skipped: "idle",
  reserved: "accent",
  written: "ok",
  // metadata
  extracted: "ok",
  unsupported: "idle",
  // wah-copyd jobs (local copy engine)
  scheduled: "idle",
  running: "info",
  paused: "warn",
  cancelled: "idle",
  // copy engine helper / spool sender
  ready: "ok",
  starting: "info",
  restarting: "warn",
  stopping: "idle",
  stopped: "idle",
  unavailable: "err",
  idle: "ok",
  sending: "info",
  offline: "warn",
  unauthorized: "err",
  held: "info",
  // issues
  error: "err",
  warning: "warn",
};

export function toneFor(status: string): Tone {
  return TONES[status] ?? "idle";
}

export function labelFor(status: string): string {
  const s = status.replaceAll("_", " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const FORMAT_LABELS: Record<string, string> = {
  red: "RED R3D",
  sony_xavc: "Sony XAVC",
  sony_xocn: "Sony X-OCN",
  braw: "BRAW",
  canon: "Canon",
  generic: "Generic",
};

export function formatLabel(format: string): string {
  return FORMAT_LABELS[format] ?? format;
}

// Offload actions, mirroring server/src/wah_server/services/offload_status.py (ALLOWED) and
// offload_actions.py (RETRYABLE).

/** Statuses the server lets move to `canceled`. */
export const CANCELLABLE_OFFLOAD: ReadonlySet<string> = new Set([
  "registering",
  "pending",
  "not_started",
  "queued",
  "copying",
  "suspended",
  "stalled",
]);

/** Statuses a retry is accepted from. */
export const RETRYABLE_OFFLOAD: ReadonlySet<string> = new Set([
  "failed",
  "completed_with_warnings",
]);

/** Statuses that won't change without someone acting (retry/accept). */
export const SETTLED_OFFLOAD: ReadonlySet<string> = new Set([
  "completed",
  "completed_with_warnings",
  "failed",
  "canceled",
]);

/** "Needs attention": still in progress (incl. reconciling), or ended with problems. */
export const needsAttention = (status: string) => status !== "completed" && status !== "canceled";
