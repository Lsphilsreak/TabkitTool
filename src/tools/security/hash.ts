/** Hashes and HMACs with @noble/hashes: synchronous, so they work from file:// and in Node tests. */
import { hmac } from "@noble/hashes/hmac.js";
import { md5, sha1 } from "@noble/hashes/legacy.js";
import { sha224, sha256, sha384, sha512 } from "@noble/hashes/sha2.js";
import { sha3_256, sha3_512 } from "@noble/hashes/sha3.js";
import { b64ToBytes, bytesToB64, bytesToHex, hexToBytes, utf8Encode } from "../../lib/bytes";

import type { CHash } from "@noble/hashes/utils.js";

export interface Algo { id: string; name: string; hash: CHash; bits: number; weak?: boolean; hmac?: boolean }

export const ALGOS: Algo[] = [
  { id: "md5", name: "MD5", hash: md5, bits: 128, weak: true, hmac: true },
  { id: "sha1", name: "SHA-1", hash: sha1, bits: 160, weak: true, hmac: true },
  { id: "sha224", name: "SHA-224", hash: sha224, bits: 224 },
  { id: "sha256", name: "SHA-256", hash: sha256, bits: 256, hmac: true },
  { id: "sha384", name: "SHA-384", hash: sha384, bits: 384, hmac: true },
  { id: "sha512", name: "SHA-512", hash: sha512, bits: 512, hmac: true },
  { id: "sha3-256", name: "SHA3-256", hash: sha3_256, bits: 256 },
  { id: "sha3-512", name: "SHA3-512", hash: sha3_512, bits: 512 },
];

export const HMAC_ALGOS = ALGOS.filter((a) => a.hmac);

export type OutFormat = "hex" | "HEX" | "base64";

export function formatDigest(b: Uint8Array, f: OutFormat): string {
  if (f === "base64") return bytesToB64(b);
  const h = bytesToHex(b);
  return f === "HEX" ? h.toUpperCase() : h;
}

export type KeyFormat = "text" | "hex" | "base64";

export function keyBytes(key: string, f: KeyFormat): Uint8Array {
  if (f === "text") return utf8Encode(key);
  if (f === "hex") {
    try { return hexToBytes(key); } catch { throw new Error("The key is not valid hex (use pairs of 0-9 and a-f)."); }
  }
  try { return b64ToBytes(key.trim()); } catch { throw new Error("The key is not valid Base64."); }
}

export interface Digest { algo: Algo; bytes: Uint8Array }

/** All hashes (or HMACs when `key` is given) of `data`. */
export function digestAll(data: Uint8Array, key?: Uint8Array): Digest[] {
  const list = key ? HMAC_ALGOS : ALGOS;
  return list.map((algo) => ({ algo, bytes: key ? hmac(algo.hash, key, data) : algo.hash(data) }));
}

/** Incremental hashing for files, read in chunks so the page stays responsive. */
export function createHashers(key?: Uint8Array) {
  const list = key ? HMAC_ALGOS : ALGOS;
  const hs = list.map((algo) => ({ algo, h: key ? hmac.create(algo.hash, key) : algo.hash.create() }));
  return {
    update(chunk: Uint8Array) { for (const x of hs) x.h.update(chunk); },
    digest(): Digest[] { return hs.map((x) => ({ algo: x.algo, bytes: x.h.digest() })); },
  };
}

/**
 * Normalises a pasted hash for comparison: drops spaces, colons, "0x", and a "sha256:" style prefix.
 * Returns the bytes it represents (hex or Base64), or null.
 */
export function parseExpected(text: string): Uint8Array | null {
  const t = text.trim().replace(/^[a-z0-9-]+[:=]\s*(?=[A-Za-z0-9+/=]{16,}$)/i, "").replace(/^0x/i, "");
  if (!t) return null;
  const hex = t.replace(/[\s:]/g, "");
  if (/^[0-9a-f]+$/i.test(hex) && hex.length % 2 === 0) return hexToBytes(hex);
  try { return b64ToBytes(t.replace(/\s/g, "")); } catch { return null; }
}

const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);

/** Index of the digest that equals the expected value, or -1. */
export function findMatch(digests: Digest[], expected: Uint8Array | null): number {
  if (!expected) return -1;
  return digests.findIndex((d) => same(d.bytes, expected));
}

/** Home page: a lone hex string of a typical digest length. */
export function detectHash(text: string): { score: number; note: string } | null {
  const t = text.trim();
  if (t.length > 130 || t.length < 32) return null;
  if (!/^[0-9a-fA-F]+$/.test(t)) return null;
  const name = { 32: "an MD5", 40: "a SHA-1", 64: "a SHA-256", 128: "a SHA-512" }[t.length];
  return name ? { score: 0.6, note: `Looks like ${name} hash: compare it with your data` } : null;
}
