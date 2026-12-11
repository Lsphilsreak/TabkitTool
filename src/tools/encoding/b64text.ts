/** Text ⇄ Base64 for the "Base64 encode & decode" tool. Pure, safe in Node tests. */
import { decodeB64, encodeB64, type B64Info, type B64Options } from "./b64";
import { utf8Encode } from "../../lib/bytes";

export type Charset = "utf-8" | "utf-16le" | "windows-1252";

export const CHARSETS: { value: Charset; label: string }[] = [
  { value: "utf-8", label: "UTF-8" },
  { value: "utf-16le", label: "UTF-16 LE" },
  { value: "windows-1252", label: "Latin-1" },
];

export const charsetLabel = (c: Charset) => CHARSETS.find((x) => x.value === c)!.label;

export interface TextResult {
  bytes: Uint8Array;
  info: B64Info;
  /** The decoded text, or null when the bytes are not valid in the chosen charset. */
  text: string | null;
}

/** Decodes Base64 (any flavour decodeB64 accepts) and reads the bytes as text. Throws on bad Base64. */
export function base64ToText(input: string, charset: Charset = "utf-8"): TextResult {
  const { bytes, info } = decodeB64(input);
  let text: string | null;
  try { text = new TextDecoder(charset, { fatal: true }).decode(bytes); } catch { text = null; }
  return { bytes, info, text };
}

let cp1252: Map<string, number> | null = null;
/** Character → byte for Windows-1252, built from the browser's own decoder so both directions agree. */
function cp1252Table(): Map<string, number> {
  if (cp1252) return cp1252;
  const all = new TextDecoder("windows-1252").decode(Uint8Array.from({ length: 256 }, (_, i) => i));
  cp1252 = new Map([...all].map((ch, i) => [ch, i]));
  return cp1252;
}

/** Text → bytes in the given charset. Throws if a character has no Latin-1 byte. */
export function textToBytes(text: string, charset: Charset = "utf-8"): Uint8Array {
  if (charset === "utf-8") return utf8Encode(text);
  if (charset === "utf-16le") {
    const out = new Uint8Array(text.length * 2);
    for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); out[2 * i] = c & 0xff; out[2 * i + 1] = c >> 8; }
    return out;
  }
  const table = cp1252Table();
  const out: number[] = [];
  let pos = 0;
  for (const ch of text) {
    pos++;
    const b = table.get(ch);
    if (b === undefined) throw new Error(`Character ${pos} “${ch}” has no Latin-1 byte. Use UTF-8 for this text.`);
    out.push(b);
  }
  return Uint8Array.from(out);
}

export function textToBase64(text: string, charset: Charset = "utf-8", opts: B64Options = {}): string {
  return encodeB64(textToBytes(text, charset), opts);
}

/** Splits input into one value per non-empty line (for converting a list of values). */
export function splitLines(input: string): string[] {
  return input.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
}
