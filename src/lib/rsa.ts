/**
 * RSA compatible with Java/Kotlin:
 *   Cipher.getInstance("RSA/ECB/PKCS1Padding") + X509EncodedKeySpec / PKCS8EncodedKeySpec + Base64
 * Pure TypeScript (BigInt), runs in the browser and in Node tests. Nothing leaves the machine.
 */
import { bigIntToBytes, bytesToBigInt, decodeOid, keyTextToDer, parseDer, value, type Asn1 } from "./asn1";
import { b64ToBytes, bytesToB64, utf8Encode } from "./bytes";

const RSA_OID = "1.2.840.113549.1.1.1";

export interface RsaPublicKey {
  n: bigint;
  e: bigint;
  bits: number;
  byteLength: number;
  /** PKCS#1 v1.5 limit: k - 11 */
  maxInputBytes: number;
  format: string;
  /** true for X.509 SubjectPublicKeyInfo ("BEGIN PUBLIC KEY"), which X509EncodedKeySpec accepts */
  javaCompatible: boolean;
}

export interface RsaPrivateKey extends RsaPublicKey {
  d: bigint;
  p: bigint;
  q: bigint;
  dp: bigint;
  dq: bigint;
  qi: bigint;
}

const ints = (der: Uint8Array, seq: Asn1) => (seq.children ?? []).filter((c) => c.tag === 0x02).map((c) => bytesToBigInt(value(der, c)));

function sizeInfo(n: bigint) {
  const bits = n.toString(2).length;
  const k = Math.ceil(bits / 8);
  return { bits, byteLength: k, maxInputBytes: k - 11 };
}

/** Parses an RSA public key: X.509 SubjectPublicKeyInfo (Java's X509EncodedKeySpec) or PKCS#1. */
export function parsePublicKey(text: string): RsaPublicKey {
  const { der, label } = keyTextToDer(text);
  if (label && /PRIVATE/.test(label)) throw new Error("This is a PRIVATE key. Paste the PUBLIC key only.");
  if (label === "CERTIFICATE") throw new Error("This is a certificate. Paste the public key, or open it in the PEM & cert inspector to extract it.");
  let top: Asn1;
  try { top = parseDer(der); } catch { throw new Error("Not a valid public key (could not read DER)."); }
  if (top.tag !== 0x30 || !top.children) throw new Error("Not a valid public key (expected a DER SEQUENCE).");
  const [a, b] = top.children;
  if (a?.tag === 0x02 && b?.tag === 0x02) {
    const [n, e] = ints(der, top);
    return { n, e, ...sizeInfo(n), format: "PKCS#1 (RSA PUBLIC KEY)", javaCompatible: false };
  }
  if (a?.tag === 0x30 && b?.tag === 0x03) {
    const oidNode = a.children?.[0];
    if (!oidNode || oidNode.tag !== 0x06) throw new Error("Missing algorithm identifier.");
    if (decodeOid(value(der, oidNode)) !== RSA_OID) throw new Error("This public key is not an RSA key (e.g. EC). RSA is required.");
    if (der[b.start] !== 0) throw new Error("Unexpected BIT STRING padding.");
    const inner = parseDer(der, b.start + 1, b.end);
    const [n, e] = ints(der, inner);
    if (n == null || e == null) throw new Error("Not an RSA public key.");
    return { n, e, ...sizeInfo(n), format: "X.509 SubjectPublicKeyInfo", javaCompatible: true };
  }
  throw new Error("Unrecognised key format. Expected an X.509 (SubjectPublicKeyInfo) RSA public key.");
}

/** Parses an RSA private key: PKCS#8 ("BEGIN PRIVATE KEY", Java's PKCS8EncodedKeySpec) or PKCS#1 ("BEGIN RSA PRIVATE KEY"). */
export function parsePrivateKey(text: string): RsaPrivateKey {
  const { der, label } = keyTextToDer(text);
  if (label === "ENCRYPTED PRIVATE KEY" || /ENCRYPTED/.test(text.slice(0, 200))) throw new Error("This private key is password-protected. Export it without a password (e.g. openssl pkcs8 -nocrypt) first.");
  if (label && /PUBLIC/.test(label)) throw new Error("This is a PUBLIC key. Paste the PRIVATE key to decrypt.");
  let top: Asn1;
  try { top = parseDer(der); } catch { throw new Error("Not a valid private key (could not read DER)."); }
  if (top.tag !== 0x30 || !top.children) throw new Error("Not a valid private key.");
  let seq = top;
  let format = "PKCS#1 (RSA PRIVATE KEY)";
  const c = top.children;
  if (c[0]?.tag === 0x02 && c[1]?.tag === 0x30 && c[2]?.tag === 0x04) {
    const oidNode = c[1].children?.[0];
    if (!oidNode || decodeOid(value(der, oidNode)) !== RSA_OID) throw new Error("This private key is not an RSA key.");
    seq = parseDer(der, c[2].start, c[2].end);
    format = "PKCS#8 (PRIVATE KEY)";
  }
  const v = ints(der, seq);
  if (v.length < 9) throw new Error("Not an RSA private key.");
  const [, n, e, d, p, q, dp, dq, qi] = v;
  return { n, e, d, p, q, dp, dq, qi, ...sizeInfo(n), format, javaCompatible: format.startsWith("PKCS#8") };
}

export function modPow(base: bigint, exp: bigint, mod: bigint): bigint {
  let r = 1n;
  base %= mod;
  while (exp > 0n) {
    if (exp & 1n) r = (r * base) % mod;
    exp >>= 1n;
    base = (base * base) % mod;
  }
  return r;
}

function randomNonZero(len: number): Uint8Array {
  const out = new Uint8Array(len);
  const buf = new Uint8Array(len + 16);
  let filled = 0;
  while (filled < len) {
    crypto.getRandomValues(buf);
    for (let i = 0; i < buf.length && filled < len; i++) if (buf[i] !== 0) out[filled++] = buf[i];
  }
  return out;
}

export const byteLength = (text: string) => utf8Encode(text).length;

/** PKCS#1 v1.5 encrypt raw bytes. Returns Base64. */
export function encryptBytes(message: Uint8Array, key: RsaPublicKey): string {
  const k = key.byteLength;
  if (message.length > k - 11) throw new Error(`Input is ${message.length} bytes; this ${key.bits}-bit key can encrypt at most ${k - 11} bytes.`);
  // EM = 0x00 || 0x02 || PS (non-zero random, >= 8 bytes) || 0x00 || M
  const em = new Uint8Array(k);
  em[1] = 0x02;
  em.set(randomNonZero(k - 3 - message.length), 2);
  em.set(message, k - message.length);
  const c = modPow(bytesToBigInt(em), key.e, key.n);
  return bytesToB64(bigIntToBytes(c, k));
}

/** Same as Kotlin's String.encryptRSA(publicKey): UTF-8 in, Base64 out. */
export function encryptRSA(text: string, key: RsaPublicKey | string): string {
  return encryptBytes(utf8Encode(text), typeof key === "string" ? parsePublicKey(key) : key);
}

/** PKCS#1 v1.5 decrypt Base64 (or URL-safe Base64) ciphertext. Returns the message bytes. */
export function decryptBytes(cipherB64: string, key: RsaPrivateKey): Uint8Array {
  let c: Uint8Array;
  try { c = b64ToBytes(cipherB64); } catch { throw new Error("The encrypted value is not valid Base64."); }
  const k = key.byteLength;
  if (c.length !== k) throw new Error(`The encrypted value is ${c.length} bytes; a ${key.bits}-bit key expects ${k} bytes. Wrong key, or the value was cut off.`);
  const ci = bytesToBigInt(c);
  if (ci >= key.n) throw new Error("The encrypted value does not fit this key. Wrong key?");
  // CRT
  const m1 = modPow(ci, key.dp, key.p);
  const m2 = modPow(ci, key.dq, key.q);
  let h = (key.qi * (m1 - m2)) % key.p;
  if (h < 0n) h += key.p;
  const m = m2 + h * key.q;
  const em = bigIntToBytes(m, k);
  if (em[0] !== 0 || em[1] !== 2) throw new Error("Decryption failed: padding is not PKCS#1 v1.5. Wrong private key, or the value was encrypted with OAEP.");
  let i = 2;
  while (i < k && em[i] !== 0) i++;
  if (i === k || i < 10) throw new Error("Decryption failed: bad PKCS#1 v1.5 padding. Wrong private key?");
  return em.slice(i + 1);
}

/** Public half of a private key, as X.509 SubjectPublicKeyInfo DER. */
export function publicKeyDer(key: { n: bigint; e: bigint }): Uint8Array {
  const int = (v: bigint) => {
    let b = bigIntToBytes(v);
    if (b[0] & 0x80) b = Uint8Array.of(0, ...b);
    return tlv(0x02, b);
  };
  const rsaPub = tlv(0x30, concat(int(key.n), int(key.e)));
  const algId = tlv(0x30, concat(Uint8Array.of(0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01), Uint8Array.of(0x05, 0x00)));
  return tlv(0x30, concat(algId, tlv(0x03, concat(Uint8Array.of(0), rsaPub))));
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

function tlv(tag: number, body: Uint8Array): Uint8Array {
  const n = body.length;
  const len = n < 128 ? [n] : n < 256 ? [0x81, n] : n < 65536 ? [0x82, n >> 8, n & 255] : [0x83, n >> 16, (n >> 8) & 255, n & 255];
  return concat(Uint8Array.of(tag, ...len), body);
}
