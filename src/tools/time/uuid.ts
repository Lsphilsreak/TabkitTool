/** UUID generation (v4, v7, nil, max), formatting and inspection (RFC 9562). */

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
export const bytesToUuid = (b: Uint8Array) => { const h = hex(b); return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`; };

export const NIL_UUID = "00000000-0000-0000-0000-000000000000";
export const MAX_UUID = "ffffffff-ffff-ffff-ffff-ffffffffffff";

function random(n: number): Uint8Array {
  const b = new Uint8Array(n);
  crypto.getRandomValues(b);
  return b;
}

export function uuidV4(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = random(16);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  return bytesToUuid(b);
}

/**
 * UUID v7 from a ms timestamp, a 12-bit rand_a and 8 random bytes for rand_b (only the low
 * 62 bits are used). Layout: 48-bit unix_ts_ms | ver 0111 | rand_a 12 | var 10 | rand_b 62.
 */
export function uuidV7From(ms: number, randA: number, randB: Uint8Array): string {
  const b = new Uint8Array(16);
  let t = Math.floor(ms);
  for (let i = 5; i >= 0; i--) { b[i] = t % 256; t = Math.floor(t / 256); }
  b[6] = 0x70 | ((randA >> 8) & 0x0f);
  b[7] = randA & 0xff;
  b.set(randB.subarray(0, 8), 8);
  b[8] = (b[8] & 0x3f) | 0x80;
  return bytesToUuid(b);
}

/**
 * Monotonic v7 generator: inside the same millisecond rand_a works as a counter
 * (RFC 9562 section 6.2 method 1), so a batch sorts in creation order.
 */
export function makeV7Generator(now: () => number = Date.now, rnd: (n: number) => Uint8Array = random) {
  let lastMs = -1;
  let seq = 0;
  return (): string => {
    let ms = now();
    if (ms <= lastMs) {
      ms = lastMs;
      seq++;
      if (seq > 0xfff) { ms = lastMs + 1; seq = rnd(2)[0] & 0x1ff; }
    } else {
      const r = rnd(2);
      seq = ((r[0] << 8) | r[1]) & 0x1ff; // start low so the counter has room
    }
    lastMs = ms;
    return uuidV7From(ms, seq, rnd(8));
  };
}

/* ---------- formatting ---------- */

export type Wrap = "none" | "braces" | "double" | "single";
export interface FormatOpts { upper: boolean; hyphens: boolean; wrap: Wrap }

export function formatUuid(u: string, o: FormatOpts): string {
  let s = o.hyphens ? u : u.replace(/-/g, "");
  if (o.upper) s = s.toUpperCase();
  if (o.wrap === "braces") s = `{${s}}`;
  else if (o.wrap === "double") s = `"${s}"`;
  else if (o.wrap === "single") s = `'${s}'`;
  return s;
}

export function joinUuids(list: string[], o: FormatOpts, as: "lines" | "json" | "csv"): string {
  if (as === "json") return JSON.stringify(list.map((u) => formatUuid(u, { ...o, wrap: o.wrap === "braces" ? "braces" : "none" })), null, 2);
  const f = list.map((u) => formatUuid(u, o));
  return as === "csv" ? f.join(", ") : f.join("\n");
}

/* ---------- inspect ---------- */

export interface UuidInfo {
  canonical: string;
  version: number;
  variant: "NCS" | "RFC 9562" | "Microsoft" | "Future";
  versionName: string;
  special?: "nil" | "max";
  /** creation time for v1, v6, v7 */
  timeMs?: number;
  /** 100 ns ticks since 1582-10-15 for v1/v6 */
  ticks?: bigint;
  clockSeq?: number;
  node?: string;
  /** fields for the coloured layout: [label, hex digits] in order */
  parts: { label: string; hex: string; kind: "time" | "ver" | "var" | "rand" | "node" | "seq" | "data" }[];
}

const VERSION_NAMES: Record<number, string> = {
  1: "Version 1, time and MAC address",
  2: "Version 2, DCE security",
  3: "Version 3, MD5 name-based",
  4: "Version 4, random",
  5: "Version 5, SHA-1 name-based",
  6: "Version 6, reordered time",
  7: "Version 7, Unix time and random",
  8: "Version 8, custom",
};

/** Accepts hyphens or not, braces, quotes, "urn:uuid:" prefix. Returns null when not a UUID. */
export function normalizeUuid(text: string): string | null {
  let t = text.trim().replace(/^["'`]|["'`]$/g, "").trim();
  t = t.replace(/^urn:uuid:/i, "");
  if (/^\{.*\}$/.test(t)) t = t.slice(1, -1);
  let h: string;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(t)) h = t.replace(/-/g, "");
  else if (/^[0-9a-f]{32}$/i.test(t)) h = t;
  else return null;
  h = h.toLowerCase();
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** 100 ns intervals between 1582-10-15 and 1970-01-01. */
const GREGORIAN_OFFSET = 0x01b21dd213814000n;

/** Explain why a near-UUID is invalid. */
export function uuidProblem(text: string): string {
  const t = text.trim().replace(/^urn:uuid:/i, "").replace(/^\{|\}$/g, "");
  const bad = t.replace(/[0-9a-f-]/gi, "");
  if (bad) return `"${bad[0]}" is not a hex digit.`;
  const digits = t.replace(/-/g, "").length;
  if (digits !== 32) return `A UUID has 32 hex digits, this has ${digits}.`;
  return "Hyphens should split it 8-4-4-4-12.";
}

export function inspectUuid(text: string): UuidInfo | null {
  const c = normalizeUuid(text);
  if (!c) return null;
  const h = c.replace(/-/g, "");
  const version = parseInt(h[12], 16);
  const v8 = parseInt(h[16], 16);
  const variant: UuidInfo["variant"] = v8 < 8 ? "NCS" : v8 < 12 ? "RFC 9562" : v8 < 14 ? "Microsoft" : "Future";
  const info: UuidInfo = { canonical: c, version, variant, versionName: variant === "RFC 9562" ? (VERSION_NAMES[version] ?? `Version ${version}, not defined`) : `Not an RFC 9562 UUID (${variant} variant)`, parts: [] };
  if (c === NIL_UUID) return { ...info, special: "nil", versionName: "Nil UUID (all zeros)", parts: [{ label: "All zero", hex: h, kind: "data" }] };
  if (c === MAX_UUID) return { ...info, special: "max", versionName: "Max UUID (all ones)", parts: [{ label: "All ones", hex: h, kind: "data" }] };
  if (variant !== "RFC 9562") { info.parts = [{ label: "Data", hex: h, kind: "data" }]; return info; }

  const clockSeq = parseInt(h.slice(16, 20), 16) & 0x3fff;
  if (version === 1) {
    const ticks = (BigInt("0x" + h.slice(13, 16)) << 48n) | (BigInt("0x" + h.slice(8, 12)) << 32n) | BigInt("0x" + h.slice(0, 8));
    Object.assign(info, { ticks, timeMs: Number((ticks - GREGORIAN_OFFSET) / 10000n), clockSeq, node: h.slice(20).match(/../g)!.join(":") });
    info.parts = [
      { label: "time_low", hex: h.slice(0, 8), kind: "time" }, { label: "time_mid", hex: h.slice(8, 12), kind: "time" },
      { label: "version", hex: h[12], kind: "ver" }, { label: "time_high", hex: h.slice(13, 16), kind: "time" },
      { label: "variant + clock_seq", hex: h.slice(16, 20), kind: "seq" }, { label: "node", hex: h.slice(20), kind: "node" },
    ];
  } else if (version === 6) {
    const ticks = (BigInt("0x" + h.slice(0, 12)) << 12n) | BigInt("0x" + h.slice(13, 16));
    Object.assign(info, { ticks, timeMs: Number((ticks - GREGORIAN_OFFSET) / 10000n), clockSeq, node: h.slice(20).match(/../g)!.join(":") });
    info.parts = [
      { label: "time_high", hex: h.slice(0, 8), kind: "time" }, { label: "time_mid", hex: h.slice(8, 12), kind: "time" },
      { label: "version", hex: h[12], kind: "ver" }, { label: "time_low", hex: h.slice(13, 16), kind: "time" },
      { label: "variant + clock_seq", hex: h.slice(16, 20), kind: "seq" }, { label: "node", hex: h.slice(20), kind: "node" },
    ];
  } else if (version === 7) {
    info.timeMs = parseInt(h.slice(0, 12), 16);
    info.parts = [
      { label: "unix_ts_ms", hex: h.slice(0, 12), kind: "time" }, { label: "version", hex: h[12], kind: "ver" },
      { label: "rand_a", hex: h.slice(13, 16), kind: "rand" }, { label: "variant + rand_b", hex: h[16], kind: "var" }, { label: "rand_b", hex: h.slice(17), kind: "rand" },
    ];
  } else {
    info.parts = [
      { label: version === 4 ? "random" : "data", hex: h.slice(0, 12), kind: version === 4 ? "rand" : "data" }, { label: "version", hex: h[12], kind: "ver" },
      { label: version === 4 ? "random" : "data", hex: h.slice(13, 16), kind: version === 4 ? "rand" : "data" }, { label: "variant", hex: h[16], kind: "var" },
      { label: version === 4 ? "random" : "data", hex: h.slice(17), kind: version === 4 ? "rand" : "data" },
    ];
  }
  return info;
}

/** Fixed example: a v7 UUID created 2026-12-01 02:30:00 UTC. */
export const SAMPLE_UUID_V7 = uuidV7From(Date.UTC(2026, 11, 1, 2, 30, 0), 0x3a5, new Uint8Array([0x9b, 0x41, 0xc2, 0x7e, 0x55, 0x0d, 0x8f, 0x16]));
