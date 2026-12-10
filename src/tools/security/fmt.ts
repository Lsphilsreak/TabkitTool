/** Small formatting helpers shared by the security tools. Pure, safe in Node tests. */

const UNITS: [number, string, string][] = [
  [365 * 86400, "year", "years"],
  [30 * 86400, "month", "months"],
  [86400, "day", "days"],
  [3600, "h", "h"],
  [60, "min", "min"],
  [1, "s", "s"],
];

/** "2 h", "3 days 4 h", "23 h 59 min", "73 years". Two units while the first is below 10 (always for hours), rounded down. */
export function duration(seconds: number): string {
  const s = Math.abs(Math.round(seconds));
  if (s < 1) return "0 s";
  for (let i = 0; i < UNITS.length; i++) {
    const [size, one, many] = UNITS[i];
    if (s < size) continue;
    const n = Math.floor(s / size);
    let out = `${n} ${n === 1 ? one : many}`;
    const next = UNITS[i + 1];
    if (next && (n < 10 || size === 3600)) {
      // 12 months of 30 days are shorter than a year: never say "12 months"
      const m = Math.min(Math.floor((s - n * size) / next[0]), size === 365 * 86400 ? 11 : Infinity);
      if (m > 0) out += ` ${m} ${m === 1 ? next[1] : next[2]}`;
    }
    return out;
  }
  return `${s} s`;
}

/** "in 2 h" or "3 days ago", relative to `now` (both in ms). */
export function relative(whenMs: number, nowMs: number): string {
  const diff = (whenMs - nowMs) / 1000;
  if (Math.abs(diff) < 1) return "now";
  return diff > 0 ? `in ${duration(diff)}` : `${duration(diff)} ago`;
}

/** "2026-12-10 02:50:30 UTC" */
export function utc(d: Date): string {
  if (isNaN(d.getTime())) return "Invalid date";
  return d.toISOString().replace("T", " ").replace(/\.\d+Z$/, " UTC");
}

/** "2026-12-10 09:50:30 GMT+7" in the browser's time zone. */
export function local(d: Date): string {
  if (isNaN(d.getTime())) return "Invalid date";
  const p = (n: number) => String(n).padStart(2, "0");
  const off = -d.getTimezoneOffset();
  const tz = "GMT" + (off === 0 ? "" : (off > 0 ? "+" : "-") + Math.floor(Math.abs(off) / 60) + (Math.abs(off) % 60 ? ":" + p(Math.abs(off) % 60) : ""));
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())} ${tz}`;
}

export type Validity = "valid" | "expired" | "not-yet";

/** Validity of a [from, to] window at `now` (ms). Missing ends are open. */
export function validity(fromMs: number | null, toMs: number | null, nowMs: number): Validity {
  if (fromMs != null && nowMs < fromMs) return "not-yet";
  if (toMs != null && nowMs >= toMs) return "expired";
  return "valid";
}

export const VALIDITY_LABEL: Record<Validity, string> = { valid: "Valid", expired: "Expired", "not-yet": "Not yet valid" };
export const VALIDITY_KIND: Record<Validity, "ok" | "err" | "warn"> = { valid: "ok", expired: "err", "not-yet": "warn" };

/** Uppercase hex with a separator: "A6:33:D4" */
export const colonHex = (b: Uint8Array, sep = ":") => Array.from(b, (x) => x.toString(16).padStart(2, "0").toUpperCase()).join(sep);
