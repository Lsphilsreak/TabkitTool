/** RSA decrypt helpers: batch decryption with per-line results, and home page detection. */
import { b64ToBytes, bytesToHex, utf8Decode } from "../../lib/bytes";
import { decryptBytes, parsePrivateKey, type RsaPrivateKey } from "../../lib/rsa";

export interface DecryptRow {
  /** 1-based line number in the input */
  line: number;
  ok: boolean;
  /** UTF-8 text, or lowercase hex when the bytes are not valid UTF-8 */
  out: string;
  utf8: boolean;
  bytes: number;
  error?: string;
}

/** Non-empty lines with their line numbers; quotes and trailing commas from code are dropped. */
export function cipherLines(text: string): { line: number; value: string }[] {
  return text.replace(/\r/g, "").split("\n")
    .map((l, i) => ({ line: i + 1, value: l.trim().replace(/^["'`]|["'`]?,?$/g, "") }))
    .filter((l) => l.value !== "");
}

export function decryptOne(value: string, key: RsaPrivateKey): Omit<DecryptRow, "line"> {
  try {
    const bytes = decryptBytes(value, key);
    try { return { ok: true, out: utf8Decode(bytes, true), utf8: true, bytes: bytes.length }; }
    catch { return { ok: true, out: bytesToHex(bytes), utf8: false, bytes: bytes.length }; }
  } catch (e) {
    return { ok: false, out: "", utf8: false, bytes: 0, error: (e as Error).message };
  }
}

export function decryptLines(text: string, key: RsaPrivateKey): DecryptRow[] {
  return cipherLines(text).map(({ line, value }) => ({ line, ...decryptOne(value, key) }));
}

const CIPHER_LENGTHS = new Set([128, 256, 384, 512]);

export function detectRsaDecrypt(text: string): { score: number; note: string } | null {
  const t = text.trim();
  if (t.length < 160 || t.length > 8000) return null;
  if (/-----BEGIN (RSA )?PRIVATE KEY-----/.test(t) || /^MII[A-Za-z0-9+/=\s]{400,}$/.test(t)) {
    try { const k = parsePrivateKey(t); return { score: 0.8, note: `RSA ${k.bits}-bit private key: decrypt values with it` }; } catch { return null; }
  }
  if (t.length <= 700 && /^[A-Za-z0-9+/_-]+={0,2}$/.test(t)) {
    try {
      const n = b64ToBytes(t).length;
      if (CIPHER_LENGTHS.has(n)) return { score: 0.45, note: `Looks like RSA ciphertext (${n * 8}-bit key)` };
    } catch { /* not Base64 */ }
  }
  return null;
}
