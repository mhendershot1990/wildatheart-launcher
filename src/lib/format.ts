const UNITS = ["B", "KB", "MB", "GB", "TB"];

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes)) return "—";
  let value = bytes;
  let unit = 0;
  while (value >= 1000 && unit < UNITS.length - 1) {
    value /= 1000;
    unit += 1;
  }
  return `${value.toFixed(value < 10 && unit > 0 ? 1 : 0)} ${UNITS[unit]}`;
}

export function formatDuration(frames: number | null, fps: string | null): string {
  if (frames === null || !fps) return "—";
  const [num, den = "1"] = fps.split("/");
  const rate = Math.round(Number(num) / Number(den));
  const totalSeconds = Math.floor(frames / rate);
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function formatTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** "24000/1001" → "23.976", "25" → "25". */
export function formatFps(fps: string | null): string {
  if (!fps) return "—";
  const [num, den = "1"] = fps.split("/");
  const value = Number(num) / Number(den);
  return Number.isInteger(value) ? String(value) : value.toFixed(3).replace(/0+$/, "");
}

export function dayLabel(dayNumber: number | undefined): string {
  return dayNumber === undefined ? "—" : `D${String(dayNumber).padStart(2, "0")}`;
}
