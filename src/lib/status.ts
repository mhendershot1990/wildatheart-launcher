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
  pending: "idle",
  not_started: "warn",
  queued: "idle",
  stalled: "warn",
  reconciling: "info",
  completed: "ok",
  completed_with_warnings: "warn",
  failed: "err",
  canceled: "idle",
  // proxy jobs / proxies
  claimed: "info",
  rendering: "accent",
  completed_with_errors: "warn",
  none: "idle",
  // metadata
  extracted: "ok",
  unsupported: "idle",
  // destinations
  Success: "ok",
  Failed: "err",
  Warnings: "warn",
  Canceled: "idle",
  Stopped: "warn",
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
