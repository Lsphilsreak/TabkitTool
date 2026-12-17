/**
 * Cron expressions: parse (5 fields, or 6 with seconds first), describe in plain English, and list
 * the next run times in a time zone. Pure, safe in Node tests.
 */
import { wallTime, wallToEpoch } from "./timefmt";

export interface CronField {
  /** Sorted, unique allowed values. */
  values: number[];
  /** True for "*" or "?" (no restriction). */
  any: boolean;
  /** The field text as written. */
  text: string;
}

export interface Cron {
  seconds: CronField | null;
  minute: CronField;
  hour: CronField;
  dom: CronField;
  month: CronField;
  dow: CronField;
  /** The 5- or 6-field form, with a macro expanded. */
  expanded: string;
  macro: string | null;
}

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const DAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
export const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export const MACROS: Record<string, string> = {
  "@yearly": "0 0 1 1 *", "@annually": "0 0 1 1 *", "@monthly": "0 0 1 * *", "@weekly": "0 0 * * 0",
  "@daily": "0 0 * * *", "@midnight": "0 0 * * *", "@hourly": "0 * * * *",
};

interface Spec { name: string; min: number; max: number; names?: string[]; nameBase?: number }
const SPECS: Record<"seconds" | "minute" | "hour" | "dom" | "month" | "dow", Spec> = {
  seconds: { name: "second", min: 0, max: 59 },
  minute: { name: "minute", min: 0, max: 59 },
  hour: { name: "hour", min: 0, max: 23 },
  dom: { name: "day of month", min: 1, max: 31 },
  month: { name: "month", min: 1, max: 12, names: MONTHS, nameBase: 1 },
  dow: { name: "day of week", min: 0, max: 7, names: DAYS, nameBase: 0 },
};

function parseNum(tok: string, s: Spec): number {
  const up = tok.toUpperCase();
  if (/#|^\d*[LW]$|^LW$/.test(up)) throw new Error(`“${tok}”: L, W and # are Quartz-only and not supported here.`);
  if (s.names) {
    const i = s.names.indexOf(up);
    if (i >= 0) return i + (s.nameBase ?? 0);
  }
  if (!/^\d+$/.test(tok)) throw new Error(`“${tok}” is not a valid ${s.name}.`);
  const n = Number(tok);
  if (n < s.min || n > s.max) throw new Error(`${s.name[0].toUpperCase() + s.name.slice(1)} ${n} is out of range (${s.min}–${s.max}).`);
  return n;
}

function parseField(text: string, s: Spec): CronField {
  if (text === "*" || text === "?") {
    if (text === "?" && s.name !== "day of month" && s.name !== "day of week") throw new Error(`“?” is only allowed in the day fields.`);
    return { values: range(s.min, s.name === "day of week" ? 6 : s.max, 1), any: true, text };
  }
  const out = new Set<number>();
  for (const part of text.split(",")) {
    if (!part) throw new Error(`Empty item in “${text}”.`);
    const [base, stepText, extra] = part.split("/");
    if (extra !== undefined) throw new Error(`“${part}” has more than one “/”.`);
    let step = 1;
    if (stepText !== undefined) {
      if (!/^\d+$/.test(stepText) || Number(stepText) === 0) throw new Error(`“/${stepText}” is not a valid step.`);
      step = Number(stepText);
    }
    let lo: number, hi: number;
    if (base === "*") { lo = s.min; hi = s.max; }
    else if (base.includes("-")) {
      const [a, b] = base.split("-");
      lo = parseNum(a, s); hi = parseNum(b, s);
      if (lo > hi) throw new Error(`Range “${base}” goes backwards.`);
    } else {
      lo = parseNum(base, s);
      hi = stepText !== undefined ? s.max : lo;
    }
    for (let v = lo; v <= hi; v += step) out.add(s.name === "day of week" && v === 7 ? 0 : v);
  }
  return { values: [...out].sort((a, b) => a - b), any: false, text };
}

const range = (a: number, b: number, step: number) => { const r: number[] = []; for (let v = a; v <= b; v += step) r.push(v); return r; };

/** Parses a cron expression. Throws an Error naming the bad field. */
export function parseCron(input: string): Cron {
  let t = input.trim().replace(/\s+/g, " ");
  if (!t) throw new Error("Enter a cron expression, for example */15 9-17 * * 1-5.");
  let macro: string | null = null;
  if (t.startsWith("@")) {
    const m = t.toLowerCase();
    if (m === "@reboot") throw new Error("@reboot runs once when the machine starts, so it has no schedule.");
    if (!MACROS[m]) throw new Error(`Unknown macro “${t}”. Use @yearly, @monthly, @weekly, @daily or @hourly.`);
    macro = m; t = MACROS[m];
  }
  const parts = t.split(" ");
  if (parts.length === 7) throw new Error("7 fields looks like Quartz with a year field. Remove the year to use it here.");
  if (parts.length !== 5 && parts.length !== 6) throw new Error(`A cron expression has 5 fields (minute hour day month weekday), or 6 with seconds first. This one has ${parts.length}.`);
  const withSec = parts.length === 6;
  const [sec, mi, h, dom, mo, dow] = withSec ? parts : [null, ...parts];
  const at = (k: keyof typeof SPECS, v: string) => {
    try { return parseField(v, SPECS[k]); } catch (e) { throw new Error(`${SPECS[k].name[0].toUpperCase() + SPECS[k].name.slice(1)} field: ${(e as Error).message}`); }
  };
  return {
    seconds: sec == null ? null : at("seconds", sec),
    minute: at("minute", mi!), hour: at("hour", h!), dom: at("dom", dom!), month: at("month", mo!), dow: at("dow", dow!),
    expanded: t, macro,
  };
}

/* ---------- English ---------- */

const pad = (n: number) => String(n).padStart(2, "0");
const ordinal = (n: number) => { const s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };

function list(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return items.slice(0, -1).join(", ") + " and " + items[items.length - 1];
}

/** Collapses runs: [1,2,3,5] → ["1 through 3", "5"] using `name` for each value. */
function runs(values: number[], name: (v: number) => string): string[] {
  const out: string[] = [];
  for (let i = 0; i < values.length; i++) {
    let j = i;
    while (j + 1 < values.length && values[j + 1] === values[j] + 1) j++;
    if (j - i >= 2) out.push(`${name(values[i])} through ${name(values[j])}`);
    else for (let k = i; k <= j; k++) out.push(name(values[k]));
    i = j;
  }
  return out;
}

/** If the field is "*\/n" or "a/n" style (every n from a), returns {start, step}. */
function stepOf(f: CronField, min: number, max: number): { start: number; step: number } | null {
  const v = f.values;
  if (f.any || v.length < 2) return null;
  const step = v[1] - v[0];
  if (step < 2) return null;
  for (let i = 1; i < v.length; i++) if (v[i] - v[i - 1] !== step) return null;
  if (v[v.length - 1] + step <= max) return null; // must run to the end of the range
  return v[0] - min < step ? { start: v[0], step } : null;
}

function timePart(c: Cron): string {
  const { minute: mi, hour: h, seconds: s } = c;
  const secNote = s && !(s.values.length === 1 && s.values[0] === 0)
    ? (s.any ? "every second" : stepOf(s, 0, 59) ? `every ${stepOf(s, 0, 59)!.step} seconds` : `at second ${list(runs(s.values, String))}`)
    : null;

  let text: string;
  const mStep = stepOf(mi, 0, 59), hStep = stepOf(h, 0, 23);
  const hourWindow = !h.any && !hStep && h.values.length > 1 && h.values[h.values.length - 1] - h.values[0] === h.values.length - 1
    ? `between ${pad(h.values[0])}:00 and ${pad(h.values[h.values.length - 1])}:59` : null;
  const hourWords = h.any ? "" : hStep ? `past every ${ordinal(hStep.step)} hour${hStep.start ? ` from ${pad(hStep.start)}:00` : ""}` : hourWindow ?? `past hour ${list(runs(h.values, pad))}`;

  if (mi.any) text = h.any ? "Every minute" : hourWindow ? `Every minute, ${hourWindow}` : `Every minute ${hourWords}`;
  else if (mStep) {
    const every = `Every ${mStep.step} minutes${mStep.start ? ` from minute ${mStep.start}` : ""}`;
    text = h.any ? every : hourWindow ? `${every}, ${hourWindow}` : `${every}, ${hourWords}`;
  } else if (!h.any && !hStep && mi.values.length * h.values.length <= 8) {
    const times: string[] = [];
    for (const hh of h.values) for (const mm of mi.values) times.push(`${pad(hh)}:${pad(mm)}`);
    text = `At ${list(times)}`;
  } else if (h.any) text = mi.values.length === 1 ? `At minute ${mi.values[0]} of every hour` : `At minutes ${list(runs(mi.values, String))} of every hour`;
  else text = `At minute${mi.values.length > 1 ? "s" : ""} ${list(runs(mi.values, String))} ${hourWords}`;

  if (secNote && mi.any && h.any) return secNote[0].toUpperCase() + secNote.slice(1);
  return secNote ? `${text}, ${secNote}` : text;
}

function datePart(c: Cron): string {
  const parts: string[] = [];
  const dom = c.dom.any ? null : (() => {
    const st = stepOf(c.dom, 1, 31);
    if (st) return `every ${ordinal(st.step)} day of the month${st.start > 1 ? ` from day ${st.start}` : ""}`;
    return c.dom.values.length === 1 ? `day ${c.dom.values[0]} of the month` : `days ${list(runs(c.dom.values, String))} of the month`;
  })();
  const dow = c.dow.any ? null : list(runs(c.dow.values, (d) => DAY_NAMES[d]));
  if (dom && dow) parts.push(`on ${dom} or on ${dow}`);
  else if (dom) parts.push(`on ${dom}`);
  else if (dow) parts.push(`on ${dow}`);
  if (!c.month.any) {
    const st = stepOf(c.month, 1, 12);
    parts.push(st ? `every ${st.step} months${st.start > 1 ? ` from ${MONTH_NAMES[st.start - 1]}` : ""}` : `in ${list(runs(c.month.values, (m) => MONTH_NAMES[m - 1]))}`);
  }
  return parts.join(", ");
}

/** "At 09:30, on Monday through Friday". */
export function describeCron(c: Cron): string {
  const d = datePart(c);
  return d ? `${timePart(c)}, ${d}.` : `${timePart(c)}.`;
}

/* ---------- next runs ---------- */

function dayMatches(c: Cron, y: number, mo: number, d: number): boolean {
  if (!c.month.values.includes(mo)) return false;
  const date = new Date(Date.UTC(2000, mo - 1, d)); date.setUTCFullYear(y);
  const dow = date.getUTCDay();
  const domOk = c.dom.values.includes(d), dowOk = c.dow.values.includes(dow);
  // Classic cron: when both day fields are restricted, either one matching is enough.
  if (!c.dom.any && !c.dow.any) return domOk || dowOk;
  return domOk && dowOk;
}

/**
 * The next `count` run times strictly after `fromMs`, as epoch ms, in the zone `tz`
 * ("UTC", an IANA name, or undefined for the browser zone). Looks ahead up to 5 years.
 */
export function nextRuns(c: Cron, fromMs: number, count: number, tz?: string): number[] {
  const out: number[] = [];
  const secs = c.seconds ? c.seconds.values : [0];
  const start = wallTime(fromMs, tz);
  const day = new Date(Date.UTC(2000, start.mo - 1, start.d)); day.setUTCFullYear(start.y);
  for (let i = 0; i < 366 * 5 && out.length < count; i++, day.setUTCDate(day.getUTCDate() + 1)) {
    const y = day.getUTCFullYear(), mo = day.getUTCMonth() + 1, d = day.getUTCDate();
    if (!dayMatches(c, y, mo, d)) continue;
    for (const h of c.hour.values) {
      for (const mi of c.minute.values) {
        for (const s of secs) {
          const t = wallToEpoch({ y, mo, d, h, mi, s }, tz);
          if (t <= fromMs) continue;
          const w = wallTime(t, tz);
          if (w.h !== h || w.mi !== mi) continue; // skipped by a daylight-saving jump
          if (out.length && t <= out[out.length - 1]) continue;
          out.push(t);
          if (out.length >= count) return out;
        }
      }
    }
  }
  return out;
}

/* ---------- detect ---------- */

const FIELD = /^(\*|\?|[0-9A-Za-z]+(-[0-9A-Za-z]+)?)(\/\d+)?(,(\*|[0-9A-Za-z]+(-[0-9A-Za-z]+)?)(\/\d+)?)*$/;

export function detectCron(text: string): { score: number; note: string } | null {
  const t = text.trim();
  if (t.includes("\n") || t.length > 120) return null;
  if (MACROS[t.toLowerCase()]) return { score: 0.9, note: "Cron macro" };
  const parts = t.split(/\s+/);
  if ((parts.length !== 5 && parts.length !== 6) || !parts.every((p) => FIELD.test(p))) return null;
  if (!parts.some((p) => /[*/?]/.test(p))) return null; // "1 2 3 4 5" is just numbers
  try {
    const c = parseCron(t);
    return { score: 0.85, note: describeCron(c) };
  } catch { return null; }
}
