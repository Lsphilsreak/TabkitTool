/** Byte formats (hex, binary, decimal, code literals) and number bases. Pure, safe in Node tests. */

export type HexSep = "none" | "space" | "colon";

export function formatHex(b: Uint8Array, sep: HexSep = "none", upper = false): string {
  const s = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join(sep === "space" ? " " : sep === "colon" ? ":" : "");
  return upper ? s.toUpperCase() : s;
}

/** Accepts 48656c6c6f, 48 65 6c, 48:65:6C, 0x48 0x65, 0x48656c, \x48\x65, with line breaks. */
export function parseHex(s: string): Uint8Array {
  const t = s.trim();
  if (!t) return new Uint8Array(0);
  const clean = t.replace(/0x/gi, "").replace(/\\x/gi, "").replace(/[\s:,;-]/g, "");
  const bad = /[^0-9a-fA-F]/.exec(clean);
  if (bad) throw new Error(`"${bad[0]}" is not a hex digit (0-9, a-f).`);
  if (clean.length % 2) throw new Error(`Odd number of hex digits (${clean.length}). Each byte needs two digits.`);
  // Separated groups must be exactly 2 digits each, or one byte would be mistaken for half of another.
  const groups = t.replace(/0x|\\x/gi, " ").split(/[\s:,;-]+/).filter(Boolean);
  if (groups.length > 1) {
    const odd = groups.find((g) => g.length % 2);
    if (odd) throw new Error(`Group "${odd}" has an odd number of digits. Write each byte as two digits (0a, not a).`);
  }
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.substr(i * 2, 2), 16);
  return out;
}

export const formatBinary = (b: Uint8Array): string => Array.from(b, (x) => x.toString(2).padStart(8, "0")).join(" ");

export function parseBinary(s: string): Uint8Array {
  const clean = s.replace(/0b/gi, "").replace(/[\s,_]/g, "");
  if (!clean) return new Uint8Array(0);
  const bad = /[^01]/.exec(clean);
  if (bad) throw new Error(`"${bad[0]}" is not a binary digit (0 or 1).`);
  if (clean.length % 8) throw new Error(`${clean.length} bits is not a whole number of bytes (needs a multiple of 8).`);
  const out = new Uint8Array(clean.length / 8);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.substr(i * 8, 8), 2);
  return out;
}

/** Decimal bytes: unsigned 0..255, or signed -128..127 like a Java byte[]. */
export function formatDecimal(b: Uint8Array, signed = false): string {
  return "[" + Array.from(b, (x) => (signed && x > 127 ? x - 256 : x)).join(", ") + "]";
}

/** Accepts [72, 101], 72 101, 72,101 and signed bytes (-23 means 233). */
export function parseDecimal(s: string): Uint8Array {
  const t = s.trim().replace(/^\[|\]$/g, "").trim();
  if (!t) return new Uint8Array(0);
  const parts = t.split(/[\s,;]+/).filter(Boolean);
  const out = new Uint8Array(parts.length);
  parts.forEach((p, i) => {
    if (!/^[-+]?\d+$/.test(p)) throw new Error(`Item ${i + 1}: "${p}" is not a whole number.`);
    const n = parseInt(p, 10);
    if (n < -128 || n > 255) throw new Error(`Item ${i + 1}: ${n} does not fit in a byte (-128 to 255).`);
    out[i] = n < 0 ? n + 256 : n;
  });
  return out;
}

export type Lang = "c" | "java" | "kotlin" | "csharp" | "python" | "js";

export const LANGS: { value: Lang; label: string }[] = [
  { value: "c", label: "C / C++" },
  { value: "java", label: "Java" },
  { value: "kotlin", label: "Kotlin" },
  { value: "csharp", label: "C#" },
  { value: "js", label: "JavaScript" },
  { value: "python", label: "Python" },
];

/** A byte-array literal for source code, 12 bytes per line when long. */
export function formatLiteral(b: Uint8Array, lang: Lang, upper = false): string {
  const h = (x: number) => "0x" + (upper ? x.toString(16).toUpperCase() : x.toString(16)).padStart(2, "0");
  if (lang === "python") return 'b"' + Array.from(b, (x) => "\\x" + x.toString(16).padStart(2, "0")).join("") + '"';
  const items = Array.from(b, (x) => {
    if (lang === "java" && x > 127) return "(byte) " + h(x);
    if (lang === "kotlin" && x > 127) return h(x) + ".toByte()";
    return h(x);
  });
  const perLine = lang === "java" || lang === "kotlin" ? 8 : 12;
  const body = items.length > perLine
    ? "\n" + chunk(items, perLine).map((r) => "    " + r.join(", ")).join(",\n") + "\n"
    : items.length ? " " + items.join(", ") + " " : "";
  switch (lang) {
    case "c": return `unsigned char data[${b.length}] = {${body}};`;
    case "java": return `byte[] data = {${body}};`;
    case "kotlin": return `val data = byteArrayOf(${body.replace(/^ | $/g, "")})`;
    case "csharp": return `byte[] data = {${body}};`;
    case "js": return `const data = new Uint8Array([${body.replace(/^ | $/g, "")}]);`;
  }
}

const chunk = <T,>(a: T[], n: number): T[][] => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

/**
 * Reads a byte-array literal back: takes the part between the outer brackets (or the b"..." string)
 * and accepts 0x.. hex and decimal items, with (byte) casts and .toByte().
 */
export function parseLiteral(s: string): Uint8Array {
  const t = s.trim();
  if (!t) return new Uint8Array(0);
  const py = /^b(["'])(.*)\1$/s.exec(t);
  if (py) return parsePyBytes(py[2]);
  let body = t.replace(/\(byte\)\s*/gi, "").replace(/\.toByte\(\)/g, "");
  const eq = body.indexOf("=");
  if (eq >= 0) body = body.slice(eq + 1);
  const first = /(?<![\w.])[-+]?(?:0x[0-9a-f]+|\d+)\b/i.exec(body);
  if (!first) return new Uint8Array(0);
  const before = body.slice(0, first.index);
  const open = Math.max(before.lastIndexOf("{"), before.lastIndexOf("["), before.lastIndexOf("("));
  const inner = body.slice(open + 1).replace(/[\s}\])]*;?\s*$/, "").replace(/[}\])]+\s*;?\s*$/, "");
  const parts = inner.split(",").map((p) => p.trim()).filter(Boolean);
  const out = new Uint8Array(parts.length);
  parts.forEach((p, i) => {
    const v = p.replace(/[uU]?[lL]?$/, "");
    let n: number;
    if (/^-?0x[0-9a-f]+$/i.test(v)) n = (v.startsWith("-") ? -1 : 1) * parseInt(v.replace(/^-?0x/i, ""), 16);
    else if (/^[-+]?\d+$/.test(v)) n = parseInt(v, 10);
    else throw new Error(`Item ${i + 1}: "${p}" is not a byte value.`);
    if (n < -128 || n > 255) throw new Error(`Item ${i + 1}: ${n} does not fit in a byte.`);
    out[i] = n < 0 ? n + 256 : n;
  });
  return out;
}

function parsePyBytes(s: string): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "\\" && s[i + 1] === "x" && /^[0-9a-f]{2}$/i.test(s.substr(i + 2, 2))) { out.push(parseInt(s.substr(i + 2, 2), 16)); i += 3; }
    else if (s[i] === "\\" && s[i + 1] === "n") { out.push(10); i++; }
    else if (s[i] === "\\" && s[i + 1] === "\\") { out.push(92); i++; }
    else { const c = s.charCodeAt(i); if (c > 127) throw new Error("Python bytes literals can only hold ASCII characters."); out.push(c); }
  }
  return new Uint8Array(out);
}

/* ---------- number bases ---------- */

export type Base = 2 | 8 | 10 | 16;
const PREFIX: Record<Base, RegExp> = { 2: /^0b/i, 8: /^0o/i, 10: /^$/, 16: /^0x/i };
const DIGITS: Record<Base, RegExp> = { 2: /^[01]+$/, 8: /^[0-7]+$/, 10: /^\d+$/, 16: /^[0-9a-f]+$/i };
const NAMES: Record<Base, string> = { 2: "binary", 8: "octal", 10: "decimal", 16: "hex" };

/** Parses an integer of any size in the given base. Allows a sign, 0x/0b/0o prefixes, _ , spaces and a trailing L/n. */
export function parseBigInt(s: string, base: Base): bigint {
  let t = s.trim().replace(/[\s_,']/g, "");
  if (base === 10) t = t.replace(/[lLn]$/, "");
  let neg = false;
  if (/^[-+]/.test(t)) { neg = t[0] === "-"; t = t.slice(1); }
  t = t.replace(PREFIX[base], "");
  if (!t) throw new Error("Enter a number.");
  if (!DIGITS[base].test(t)) {
    const bad = [...t].find((c) => !DIGITS[base].test(c));
    throw new Error(`"${bad}" is not a ${NAMES[base]} digit.`);
  }
  const prefix = base === 16 ? "0x" : base === 8 ? "0o" : base === 2 ? "0b" : "";
  const v = BigInt(prefix + t);
  return neg ? -v : v;
}

/** Formats in the given base; hex is upper case when asked, binary grouped in 4s when asked. */
export function formatBigInt(v: bigint, base: Base, opts: { upper?: boolean; group?: boolean } = {}): string {
  const neg = v < 0n;
  let s = (neg ? -v : v).toString(base);
  if (base === 16 && opts.upper) s = s.toUpperCase();
  if (opts.group) {
    const n = base === 10 ? 3 : 4;
    s = s.replace(new RegExp(`\\B(?=(.{${n}})+$)`, "g"), base === 10 ? "," : " ");
  }
  return (neg ? "-" : "") + s;
}

/** Two's complement view of a value in a fixed width, or null when it does not fit. */
export function twosComplement(v: bigint, bits: number): { signed: bigint; unsigned: bigint } | null {
  const size = 1n << BigInt(bits);
  const min = -(size >> 1n);
  if (v < min || v >= size) return null;
  const unsigned = v < 0n ? v + size : v;
  const signed = unsigned >= size >> 1n ? unsigned - size : unsigned;
  return { signed, unsigned };
}

/** Bits needed to write the absolute value (0 needs 1). */
export const bitLength = (v: bigint): number => (v < 0n ? -v : v).toString(2).length;
