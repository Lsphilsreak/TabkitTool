/** Tiny DER writer and readers used by the security tools (lib/asn1.ts only reads). */
import { parseDer, value, type Asn1 } from "../../lib/asn1";

export function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

export function tlv(tag: number, body: Uint8Array): Uint8Array {
  const n = body.length;
  const len = n < 128 ? [n] : n < 256 ? [0x81, n] : n < 65536 ? [0x82, n >> 8, n & 255] : [0x83, n >> 16, (n >> 8) & 255, n & 255];
  return concat(Uint8Array.of(tag, ...len), body);
}

/** Children of a constructed node, or [] for primitives. */
export const kids = (n: Asn1 | undefined): Asn1[] => n?.children ?? [];

/** Parses `der` and checks that it is exactly one DER element. */
export function parseWhole(der: Uint8Array): Asn1 {
  const n = parseDer(der);
  if (n.end !== der.length) throw new Error(`Unexpected ${der.length - n.end} extra bytes after the DER data.`);
  return n;
}

/** Contents of a BIT STRING without the leading "unused bits" byte. */
export function bitStringBytes(der: Uint8Array, n: Asn1): Uint8Array {
  return value(der, n).subarray(1);
}

/**
 * The inner PKCS#1 structures of the standard Java formats:
 * SubjectPublicKeyInfo (X509EncodedKeySpec) -> RSAPublicKey, PKCS#8 (PKCS8EncodedKeySpec) -> RSAPrivateKey.
 */
export function spkiToPkcs1(spki: Uint8Array): Uint8Array {
  const top = parseWhole(spki);
  const bit = kids(top)[1];
  if (top.tag !== 0x30 || bit?.tag !== 0x03) throw new Error("Not a SubjectPublicKeyInfo.");
  return bitStringBytes(spki, bit).slice();
}

export function pkcs8ToPkcs1(pkcs8: Uint8Array): Uint8Array {
  const top = parseWhole(pkcs8);
  const oct = kids(top)[2];
  if (top.tag !== 0x30 || oct?.tag !== 0x04) throw new Error("Not a PKCS#8 private key.");
  return value(pkcs8, oct).slice();
}
