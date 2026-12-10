/** Pure time helpers for the Unix timestamp tool: unit detection, parsing, zone-aware formatting. */

export type TsUnit = "s" | "ms" | "us" | "ns";
export const UNIT_LABEL: Record<TsUnit, string> = { s: "seconds", ms: "milliseconds", us: "microseconds", ns: "nanoseconds" };
const NS_PER: Record<TsUnit, bigint> = { s: 1_000_000_000n, ms: 1_000_000n, us: 1_000n, ns: 1n };

/** Largest instant a JS Date can hold, in ms. */
export const MAX_MS = 8.64e15;

/** Guess the unit from the number of integer digits: 10 → s, 13 → ms, 16 → µs, 19 → ns. */
export function detectUnit(intDigits: number): TsUnit {
  if (intDigits <= 11) return "s";
  if (intDigits <= 14) return "ms";
  if (intDigits <= 17) return "us";
  return "ns";
}

export interface Instant {
  /** nanoseconds since the Unix epoch (exact) */
  ns: bigint;
  /** milliseconds since the epoch, floored (for Date) */
  ms: number;
}

export interface Parsed {
  instant: Instant;
  kind: "number" | "date";
  /** unit used for a number input */
  unit?: TsUnit;
  /** unit picked automatically (for "auto" display) */
  detected?: TsUnit;
  /** how a date string was read */
  format?: string;
  note?: string;
}

const floorDiv = (a: bigint, b: bigint) => (a >= 0n ? a / b : -((-a + b - 1n) / b));

export function instantFromNs(ns: bigint): Instant {
  return { ns, ms: Number(floorDiv(ns, 1_000_000n)) };
}
export const instantFromMs = (ms: number): Instant => ({ ns: BigInt(Math.floor(ms)) * 1_000_000n + BigInt(Math.round((ms - Math.floor(ms)) * 1e6)), ms: Math.floor(ms) });

const NUM = /^([+-]?)(\d+)(?:\.(\d+))?$/;
const ISO = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:[.,](\d{1,9}))?)?)?\s*(Z|[+-]\d{2}(?::?\d{2})?)?$/i;
const RFC2822 = /^(?:(Mon|Tue|Wed|Thu|Fri|Sat|Sun),?\s+)?(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{4})\s+(\d{2}):(\d{2})(?::(\d{2}))?\s*(GMT|UTC|UT|Z|[+-]\d{4}|EST|EDT|CST|CDT|MST|MDT|PST|PDT)?$/i;

/** Parse a number (any unit) or an ISO 8601 / RFC 2822 date string. Throws a readable Error. */
export function parseTimestamp(raw: string, unit: TsUnit | "auto" = "auto"): Parsed {
  let t = raw.trim().replace(/^["']|["']$/g, "").trim();
  if (/^[+-]?\d{1,3}([_,]\d{3})+(\.\d+)?$/.test(t)) t = t.replace(/[_,]/g, ""); // 1,700,000,000
  if (!t) throw new Error("Enter a timestamp or a date.");
  const m = NUM.exec(t);
  if (m) {
    const [, sign, int, frac = ""] = m;
    const detected: TsUnit = frac ? "s" : detectUnit(int.replace(/^0+(?=\d)/, "").length);
    const u = unit === "auto" ? detected : unit;
    const per = NS_PER[u];
    // exact: integer part * per + fraction scaled to the unit
    let ns = BigInt(int) * per;
    if (frac) {
      const digits = per.toString().length - 1; // how many decimal places the unit can carry in ns
      const f = (frac + "0".repeat(digits)).slice(0, digits);
      if (digits > 0) ns += BigInt(f);
    }
    if (sign === "-") ns = -ns;
    const inst = instantFromNs(ns);
    if (Math.abs(inst.ms) > MAX_MS) throw new Error(`Out of range: ${t} ${UNIT_LABEL[u]} is beyond the year 275760. Try a smaller unit.`);
    return { instant: inst, kind: "number", unit: u, detected };
  }
  const iso = ISO.exec(t);
  if (iso) {
    const [, y, mo, d, h = "00", mi = "00", s = "00", frac = "", zone] = iso;
    const fracNs = BigInt((frac + "000000000").slice(0, 9));
    const nums = [y, mo, d, h, mi, s].map(Number);
    if (nums[1] < 1 || nums[1] > 12 || nums[2] < 1 || nums[2] > 31 || nums[3] > 23 || nums[4] > 59 || nums[5] > 60) throw new Error(`"${t}" has an out-of-range month, day or time.`);
    let ms: number;
    let note: string | undefined;
    if (zone) {
      const off = zone.toUpperCase() === "Z" ? 0 : (zone[0] === "-" ? -1 : 1) * (Number(zone.slice(1, 3)) * 60 + Number(zone.replace(":", "").slice(3, 5) || 0));
      ms = Date.UTC(nums[0], nums[1] - 1, nums[2], nums[3], nums[4], nums[5]) - off * 60000;
    } else if (iso[4] === undefined) {
      ms = Date.UTC(nums[0], nums[1] - 1, nums[2]);
      note = "A date without a time is read as midnight UTC (as JavaScript does).";
    } else {
      ms = new Date(nums[0], nums[1] - 1, nums[2], nums[3], nums[4], nums[5]).getTime();
      note = "No time zone in the text, so it is read as local time.";
    }
    const check = new Date(Date.UTC(nums[0], nums[1] - 1, nums[2]));
    if (check.getUTCDate() !== nums[2]) throw new Error(`"${y}-${mo}-${d}" is not a real date.`);
    return { instant: instantFromNs(BigInt(ms) * 1_000_000n + fracNs), kind: "date", format: "ISO 8601", note };
  }
  if (RFC2822.test(t)) {
    const ms = Date.parse(t);
    if (!isNaN(ms)) return { instant: instantFromMs(ms), kind: "date", format: "RFC 2822" };
  }
  if (/[a-z]/i.test(t) && /\d{4}/.test(t) && t.length < 80) {
    const ms = Date.parse(t);
    if (!isNaN(ms)) return { instant: instantFromMs(ms), kind: "date", format: "date text", note: "Read loosely by the browser's date parser. Check the result." };
  }
  throw new Error(`"${t.length > 40 ? t.slice(0, 40) + "…" : t}" is not a number or an ISO 8601 / RFC 2822 date.`);
}

/** The same instant in every unit, as exact integer strings (seconds may have a fraction). */
export function allUnits(i: Instant): Record<TsUnit, string> {
  const neg = i.ns < 0n;
  const abs = neg ? -i.ns : i.ns;
  const sec = abs / 1_000_000_000n;
  const rem = abs % 1_000_000_000n;
  const frac = rem === 0n ? "" : "." + rem.toString().padStart(9, "0").replace(/0+$/, "");
  return {
    s: (neg ? "-" : "") + sec.toString() + frac,
    ms: floorDiv(i.ns, 1_000_000n).toString(),
    us: floorDiv(i.ns, 1_000n).toString(),
    ns: i.ns.toString(),
  };
}

/* ---------- zones and formatting ---------- */

export const PHNOM_PENH = "Asia/Phnom_Penh";
export const localZone = (): string => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "Local"; } catch { return "Local"; } };

interface Wall { y: number; mo: number; d: number; h: number; mi: number; s: number; ms: number; weekday: string }

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function dtf(tz: string): Intl.DateTimeFormat {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric", weekday: "long", era: "short" });
    fmtCache.set(tz, f);
  }
  return f;
}

/** Wall-clock fields of an instant in a zone ("UTC", an IANA name, or undefined for the browser zone). */
export function wallTime(ms: number, tz?: string): Wall {
  const d = new Date(ms);
  if (!tz) return { y: d.getFullYear(), mo: d.getMonth() + 1, d: d.getDate(), h: d.getHours(), mi: d.getMinutes(), s: d.getSeconds(), ms: d.getMilliseconds(), weekday: WEEKDAYS[d.getDay()] };
  if (tz === "UTC") return { y: d.getUTCFullYear(), mo: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes(), s: d.getUTCSeconds(), ms: d.getUTCMilliseconds(), weekday: WEEKDAYS[d.getUTCDay()] };
  const p: Record<string, string> = {};
  for (const x of dtf(tz).formatToParts(d)) p[x.type] = x.value;
  const yr = Number(p.year) * (p.era === "BC" || p.era === "B" ? -1 : 1) + (p.era === "BC" || p.era === "B" ? 1 : 0);
  return { y: yr, mo: Number(p.month), d: Number(p.day), h: Number(p.hour) % 24, mi: Number(p.minute), s: Number(p.second), ms: ((ms % 1000) + 1000) % 1000, weekday: p.weekday };
}

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Offset of a zone from UTC at an instant, in minutes (Phnom Penh = 420). */
export function offsetMinutes(ms: number, tz?: string): number {
  if (tz === "UTC") return 0;
  if (!tz) return -new Date(ms).getTimezoneOffset();
  const w = wallTime(ms, tz);
  const asUtc = utcFromWall(w);
  return Math.round((asUtc - (ms - w.ms)) / 60000);
}

function utcFromWall(w: Pick<Wall, "y" | "mo" | "d" | "h" | "mi" | "s">): number {
  const d = new Date(Date.UTC(2000, w.mo - 1, w.d, w.h, w.mi, w.s));
  d.setUTCFullYear(w.y); // years 0-99 and negative years
  return d.getTime();
}

export function formatOffset(min: number, colon = true): string {
  const sign = min < 0 ? "-" : "+";
  const a = Math.abs(min);
  const hh = String(Math.floor(a / 60)).padStart(2, "0"), mm = String(a % 60).padStart(2, "0");
  return sign + hh + (colon ? ":" : "") + mm;
}

const p2 = (n: number) => String(n).padStart(2, "0");
const year = (y: number) => (y >= 0 && y <= 9999 ? String(y).padStart(4, "0") : (y < 0 ? "-" : "+") + String(Math.abs(y)).padStart(6, "0"));

/** "2026-12-10 10:04:05" (+ ".123" when there are milliseconds). */
export function formatWall(ms: number, tz?: string, withMs = ms % 1000 !== 0): string {
  const w = wallTime(ms, tz);
  return `${year(w.y)}-${p2(w.mo)}-${p2(w.d)} ${p2(w.h)}:${p2(w.mi)}:${p2(w.s)}${withMs ? "." + String(w.ms).padStart(3, "0") : ""}`;
}

/** ISO 8601 with the zone's offset: "2026-12-10T10:04:05+07:00". `fracNs` adds sub-second digits. */
export function isoInZone(i: Instant, tz?: string): string {
  const w = wallTime(i.ms, tz);
  const off = offsetMinutes(i.ms, tz);
  const sub = ((i.ns % 1_000_000_000n) + 1_000_000_000n) % 1_000_000_000n;
  const digits = sub === 0n ? 0 : sub % 1_000_000n === 0n ? 3 : sub % 1_000n === 0n ? 6 : 9;
  const fr = digits ? "." + sub.toString().padStart(9, "0").slice(0, digits) : "";
  return `${year(w.y)}-${p2(w.mo)}-${p2(w.d)}T${p2(w.h)}:${p2(w.mi)}:${p2(w.s)}${fr}${tz === "UTC" ? "Z" : formatOffset(off)}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** RFC 2822 with a numeric offset: "Thu, 10 Dec 2026 10:04:05 +0700". */
export function rfc2822(ms: number, tz?: string): string {
  const w = wallTime(ms, tz);
  return `${w.weekday.slice(0, 3)}, ${p2(w.d)} ${MONTHS[w.mo - 1]} ${w.y} ${p2(w.h)}:${p2(w.mi)}:${p2(w.s)} ${formatOffset(offsetMinutes(ms, tz), false)}`;
}

/** ISO week number and year (weeks start Monday, week 1 has the first Thursday). */
export function isoWeek(y: number, mo: number, d: number): { week: number; year: number } {
  const date = new Date(Date.UTC(2000, mo - 1, d));
  date.setUTCFullYear(y);
  const day = (date.getUTCDay() + 6) % 7; // Monday = 0
  date.setUTCDate(date.getUTCDate() - day + 3); // Thursday of this week
  const wy = date.getUTCFullYear();
  const jan4 = new Date(Date.UTC(2000, 0, 4));
  jan4.setUTCFullYear(wy);
  const week = 1 + Math.round(((date.getTime() - jan4.getTime()) / 864e5 - 3 + ((jan4.getUTCDay() + 6) % 7)) / 7);
  return { week, year: wy };
}

export function dayOfYear(y: number, mo: number, d: number): number {
  const a = new Date(Date.UTC(2000, mo - 1, d)); a.setUTCFullYear(y);
  const b = new Date(Date.UTC(2000, 0, 1)); b.setUTCFullYear(y);
  return Math.round((a.getTime() - b.getTime()) / 864e5) + 1;
}

/** "3 hours ago", "in 2 days", "just now". */
export function relativeTime(ms: number, now: number): string {
  const diff = ms - now;
  const a = Math.abs(diff);
  if (a < 1000) return "just now";
  const units: [number, string][] = [[365.2425 * 864e5, "year"], [30.436875 * 864e5, "month"], [7 * 864e5, "week"], [864e5, "day"], [36e5, "hour"], [6e4, "minute"], [1e3, "second"]];
  for (const [size, name] of units) {
    if (a >= size) {
      const n = Math.floor(a / size);
      const w = `${n.toLocaleString("en-US")} ${name}${n === 1 ? "" : "s"}`;
      return diff > 0 ? `in ${w}` : `${w} ago`;
    }
  }
  return "just now";
}

/** Epoch ms for a wall-clock time in a zone. Gaps (DST spring-forward) resolve forward. */
export function wallToEpoch(w: { y: number; mo: number; d: number; h: number; mi: number; s: number; ms?: number }, tz?: string): number {
  const extra = w.ms ?? 0;
  if (!tz) {
    const d = new Date(2000, w.mo - 1, w.d, w.h, w.mi, w.s, extra);
    d.setFullYear(w.y);
    return d.getTime();
  }
  const guess = utcFromWall(w);
  if (tz === "UTC") return guess + extra;
  // two passes handle offsets that change around the target time
  let t = guess - offsetMinutes(guess, tz) * 60000;
  t = guess - offsetMinutes(t, tz) * 60000;
  return t + extra;
}

/** Parse the value of <input type="datetime-local">: "2026-12-10T10:04" or with seconds/ms. */
export function parseLocalInput(v: string): { y: number; mo: number; d: number; h: number; mi: number; s: number; ms: number } | null {
  const m = /^(\d{4,6})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/.exec(v.trim());
  if (!m) return null;
  return { y: +m[1], mo: +m[2], d: +m[3], h: +m[4], mi: +m[5], s: +(m[6] ?? 0), ms: +((m[7] ?? "0") + "00").slice(0, 3) };
}

/** Format for <input type="datetime-local" step="1">. */
export function toLocalInput(ms: number, tz?: string): string {
  const w = wallTime(ms, tz);
  return `${String(w.y).padStart(4, "0")}-${p2(w.mo)}-${p2(w.d)}T${p2(w.h)}:${p2(w.mi)}:${p2(w.s)}`;
}

/* ---------- detect ---------- */

const MIN_S = 978307200; // 2001-01-01
const MAX_S = 4102444800; // 2100-01-01

/** Home page detection: 10-digit seconds or 13-digit ms in 2001..2100, or an ISO 8601 date-time. */
export function detectTimestamp(text: string): { score: number; note: string } | null {
  const t = text.trim();
  if (t.length > 40) return null;
  if (/^\d{10}$/.test(t)) {
    const n = Number(t);
    if (n >= MIN_S && n < MAX_S) return { score: 0.8, note: `Unix time: ${formatWall(n * 1000, "UTC")} UTC` };
    return null;
  }
  if (/^\d{13}$/.test(t)) {
    const n = Number(t);
    if (n >= MIN_S * 1000 && n < MAX_S * 1000) return { score: 0.8, note: `Unix time in ms: ${formatWall(n, "UTC")} UTC` };
    return null;
  }
  if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(t)) {
    try {
      const p = parseTimestamp(t);
      return { score: 0.7, note: `ISO 8601 date: Unix ${allUnits(p.instant).s}` };
    } catch { return null; }
  }
  return null;
}
