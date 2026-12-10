/** Minimal DER (ASN.1) reader plus PEM helpers. No dependencies. */
import { b64ToBytes, bytesToB64 } from "./bytes";

export interface Asn1 {
  /** full tag byte */
  tag: number;
  cls: "universal" | "application" | "context" | "private";
  constructed: boolean;
  /** tag number within its class (e.g. 0x10 SEQUENCE, or [0] for context) */
  num: number;
  /** offset of the tag byte */
  offset: number;
  /** offset of the value */
  start: number;
  /** end of the value (exclusive) */
  end: number;
  children?: Asn1[];
}

const CLASSES = ["universal", "application", "context", "private"] as const;

export function readTlv(buf: Uint8Array, pos: number, limit = buf.length): Asn1 {
  const offset = pos;
  if (pos + 2 > limit) throw new Error("Data ends too early.");
  const tag = buf[pos++];
  let num = tag & 0x1f;
  if (num === 0x1f) {
    num = 0;
    let b: number;
    do { b = buf[pos++]; num = num * 128 + (b & 0x7f); } while (b & 0x80 && pos < limit);
  }
  let len = buf[pos++];
  if (len & 0x80) {
    const n = len & 0x7f;
    if (n === 0 || n > 4) throw new Error("Unsupported DER length.");
    len = 0;
    for (let i = 0; i < n; i++) len = len * 256 + buf[pos++];
  }
  const end = pos + len;
  if (end > limit) throw new Error("Data ends too early.");
  return { tag, cls: CLASSES[tag >> 6], constructed: Boolean(tag & 0x20), num, offset, start: pos, end };
}

/** Parses a whole DER tree. Primitive OCTET/BIT STRINGs that contain valid DER are not expanded. */
export function parseDer(buf: Uint8Array, pos = 0, limit = buf.length): Asn1 {
  const node = readTlv(buf, pos, limit);
  if (node.constructed) {
    node.children = [];
    let p = node.start;
    while (p < node.end) {
      const c = parseDer(buf, p, node.end);
      node.children.push(c);
      p = c.end;
    }
  }
  return node;
}

export const value = (buf: Uint8Array, n: Asn1) => buf.subarray(n.start, n.end);

export function bytesToBigInt(bytes: Uint8Array): bigint {
  let hex = "";
  for (const b of bytes) hex += b.toString(16).padStart(2, "0");
  return hex ? BigInt("0x" + hex) : 0n;
}

export function bigIntToBytes(v: bigint, length?: number): Uint8Array {
  let hex = v.toString(16);
  if (hex.length % 2) hex = "0" + hex;
  const raw = new Uint8Array(hex.length / 2);
  for (let i = 0; i < raw.length; i++) raw[i] = parseInt(hex.substr(i * 2, 2), 16);
  if (length == null) return raw;
  if (raw.length > length) throw new Error("Value too large.");
  const out = new Uint8Array(length);
  out.set(raw, length - raw.length);
  return out;
}

export function decodeOid(bytes: Uint8Array): string {
  if (!bytes.length) return "";
  const parts = [Math.floor(bytes[0] / 40), bytes[0] % 40];
  let v = 0;
  for (let i = 1; i < bytes.length; i++) {
    v = v * 128 + (bytes[i] & 0x7f);
    if (!(bytes[i] & 0x80)) { parts.push(v); v = 0; }
  }
  if (parts[0] > 2) { parts[1] += (parts[0] - 2) * 40; parts[0] = 2; }
  return parts.join(".");
}

export interface PemBlock { label: string; der: Uint8Array }

/** Finds every PEM block in the text. */
export function pemBlocks(text: string): PemBlock[] {
  const out: PemBlock[] = [];
  const re = /-----BEGIN ([A-Z0-9 ]+)-----([\s\S]*?)-----END \1-----/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const body = m[2].replace(/^[A-Za-z-]+:.*$/gm, ""); // drop headers like Proc-Type
    out.push({ label: m[1], der: b64ToBytes(body) });
  }
  return out;
}

/** PEM block or bare Base64 (also tolerates quotes and literal \n copied from code) to DER. */
export function keyTextToDer(text: string): { der: Uint8Array; label: string | null } {
  const blocks = pemBlocks(text.replace(/\\n|\\r/g, "\n"));
  if (blocks.length) return { der: blocks[0].der, label: blocks[0].label };
  const b64 = text.replace(/\\n|\\r/g, "").replace(/["'\s]/g, "");
  if (!b64) throw new Error("Paste a key first.");
  try { return { der: b64ToBytes(b64), label: null }; }
  catch { throw new Error("The key is not valid Base64 or PEM."); }
}

export function toPem(der: Uint8Array, label: string): string {
  const b64 = bytesToB64(der);
  return `-----BEGIN ${label}-----\n${b64.match(/.{1,64}/g)!.join("\n")}\n-----END ${label}-----`;
}
