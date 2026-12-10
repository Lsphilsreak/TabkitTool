/** Base64 helpers with options and precise errors. Pure, safe in Node tests. */
import { b64ToBytes, bytesToB64 } from "../../lib/bytes";
import { parseDataUri } from "./sniff";

export interface B64Options {
  urlSafe?: boolean;
  noPad?: boolean;
  /** Wrap lines at 76 characters (MIME). */
  wrap?: boolean;
}

export function encodeB64(bytes: Uint8Array, o: B64Options = {}): string {
  let s = bytesToB64(bytes);
  if (o.urlSafe) s = s.replace(/\+/g, "-").replace(/\//g, "_");
  if (o.noPad) s = s.replace(/=+$/, "");
  if (o.wrap) s = wrapLines(s, 76);
  return s;
}

export const wrapLines = (s: string, n: number): string => (s.length <= n ? s : s.match(new RegExp(`.{1,${n}}`, "g"))!.join("\n"));

export interface B64Info {
  /** Uses - or _ (URL-safe alphabet). */
  urlSafe: boolean;
  /** Has = padding. */
  padded: boolean;
  /** Padding was missing (length not a multiple of 4 and no =). */
  unpadded: boolean;
  /** Contained whitespace or line breaks. */
  whitespace: boolean;
  /** Had a data:...;base64, prefix. */
  dataUri: string | null;
}

/**
 * Decodes standard or URL-safe Base64, with or without padding, whitespace or a data: prefix.
 * Throws with the position of the first bad character.
 */
export function decodeB64(input: string): { bytes: Uint8Array; info: B64Info } {
  let s = input.trim();
  let offset = input.length - input.trimStart().length;
  let dataUri: string | null = null;
  const m = /^data:([^,]*),/i.exec(s);
  if (m) { dataUri = m[1]; s = s.slice(m[0].length); offset += m[0].length; }
  const whitespace = /\s/.test(s);
  const compact = s.replace(/\s/g, "");
  const bad = /[^A-Za-z0-9+/\-_=]/.exec(compact);
  if (bad) {
    const pos = offset + positionInOriginal(s, compact, bad.index);
    const ch = bad[0];
    const shown = ch === "%" ? "% (the text looks URL-encoded: decode it first)" : ch === "." ? ". (a JWT has dots: use the JWT tool)" : `"${ch}"`;
    throw new Error(`Position ${pos}: ${shown} is not a Base64 character.`);
  }
  const eq = compact.indexOf("=");
  if (eq >= 0 && /[^=]/.test(compact.slice(eq))) {
    throw new Error(`Position ${offset + positionInOriginal(s, compact, eq)}: "=" padding can only appear at the end.`);
  }
  const body = compact.replace(/=+$/, "");
  if (compact.length - body.length > 2) throw new Error("Too much = padding at the end (at most two).");
  const urlSafe = /[-_]/.test(body);
  if (urlSafe && /[+/]/.test(body)) throw new Error("Mixes the standard (+ /) and URL-safe (- _) alphabets.");
  if (body.length % 4 === 1) throw new Error(`Wrong length: ${body.length} characters is one too many or too few (Base64 comes in groups of 4). The value may be cut off.`);
  const padded = compact.length !== body.length;
  if (padded && compact.length % 4 !== 0) throw new Error("Wrong padding: the length with = must be a multiple of 4.");
  return { bytes: b64ToBytes(body), info: { urlSafe, padded, unpadded: !padded && body.length % 4 !== 0, whitespace, dataUri } };
}

/** Maps an index in the whitespace-stripped string back to a 1-based position in the original. */
function positionInOriginal(original: string, compact: string, idx: number): number {
  if (original.length === compact.length) return idx + 1;
  let seen = -1;
  for (let i = 0; i < original.length; i++) {
    if (!/\s/.test(original[i])) seen++;
    if (seen === idx) return i + 1;
  }
  return idx + 1;
}

/** Strict UTF-8 decode, or null when the bytes are not valid UTF-8. */
export function tryUtf8(bytes: Uint8Array): string | null {
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { return null; }
}

/** Share of characters that are printable (letters, digits, punctuation, whitespace). */
export function printableRatio(s: string): number {
  if (!s) return 0;
  let bad = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if ((c < 32 && c !== 9 && c !== 10 && c !== 13) || c === 0x7f || (c >= 0x80 && c < 0xa0) || c === 0xfffd) bad++;
  }
  return 1 - bad / s.length;
}

/** Cheap shape check: could this whole text be Base64? */
export function isB64Shape(t: string, min = 8): boolean {
  if (t.length < min) return false;
  const c = t.replace(/\s/g, "");
  return c.length >= min && /^[A-Za-z0-9+/\-_]+={0,2}$/.test(c);
}

/**
 * Decodes only the first `chars` Base64 characters (rounded down to a multiple of 4).
 * For quick sniffing of big inputs. Returns null when that part is not valid.
 */
export function decodeB64Head(t: string, chars: number): Uint8Array | null {
  let s = t.replace(/^data:[^,]*,/i, "");
  if (s.length > chars * 2) s = s.slice(0, chars * 2);
  s = s.replace(/\s/g, "");
  if (s.length > chars) s = s.slice(0, chars - (chars % 4));
  try { return b64ToBytes(s); } catch { return null; }
}

/** Approximate decoded size from the Base64 length. */
export const b64DecodedSize = (t: string): number => {
  const c = t.replace(/^data:[^,]*,/i, "").replace(/\s/g, "").replace(/=+$/, "");
  return Math.floor((c.length * 3) / 4);
};

/** Classic hex dump: offset, 16 bytes in hex, ASCII column. */
export function hexDump(b: Uint8Array, max = 256): string {
  const lines: string[] = [];
  const n = Math.min(b.length, max);
  for (let i = 0; i < n; i += 16) {
    const row = b.subarray(i, Math.min(i + 16, n));
    const hex = Array.from(row, (x) => x.toString(16).padStart(2, "0")).join(" ");
    const asc = Array.from(row, (x) => (x >= 32 && x < 127 ? String.fromCharCode(x) : ".")).join("");
    lines.push(i.toString(16).padStart(8, "0") + "  " + hex.padEnd(47, " ") + "  " + asc);
  }
  return lines.join("\n");
}

/** Percent-decodes to raw bytes (works for binary data too, unlike decodeURIComponent). */
export function percentDecodeBytes(s: string): Uint8Array {
  const out: number[] = [];
  const enc = new TextEncoder();
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "%" && /^[0-9a-fA-F]{2}$/.test(s.substr(i + 1, 2))) { out.push(parseInt(s.substr(i + 1, 2), 16)); i += 2; continue; }
    const cp = s.codePointAt(i)!;
    if (cp > 0xffff) i++;
    for (const b of enc.encode(String.fromCodePoint(cp))) out.push(b);
  }
  return new Uint8Array(out);
}

export interface DecodedInput {
  bytes: Uint8Array;
  /** MIME type from a data: URI, if there was one. */
  declaredMime: string | null;
  source: "data-uri" | "base64" | "markup";
}

/**
 * Reads what people paste into the image and file tools: a data: URI (Base64 or percent-encoded),
 * raw Base64, or SVG/XML markup. Throws a readable error.
 */
export function decodeInput(text: string): DecodedInput {
  const t = text.trim();
  if (t.startsWith("<")) return { bytes: new TextEncoder().encode(t), declaredMime: null, source: "markup" };
  const d = parseDataUri(t);
  if (d) {
    if (!d.payload) throw new Error("The data URI has no content after the comma.");
    const bytes = d.base64 ? decodeB64(d.payload).bytes : percentDecodeBytes(d.payload);
    return { bytes, declaredMime: d.mime, source: "data-uri" };
  }
  return { bytes: decodeB64(t).bytes, declaredMime: null, source: "base64" };
}
