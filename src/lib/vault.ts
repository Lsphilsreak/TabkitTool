/**
 * End-to-end encryption for synced history.
 *
 * A history passphrase is stretched with PBKDF2-SHA-256 into an AES-256-GCM key in the browser.
 * The server only ever stores the salt, a "check" value (a known string encrypted with the key, used
 * to tell a wrong passphrase from a right one) and encrypted entries. Each ciphertext is bound to
 * its user and row id (AES-GCM additional data), so rows can't be swapped or moved between users.
 * The key is non-extractable: even "remember on this device" stores the CryptoKey object in
 * IndexedDB, never its bytes.
 */

export const PBKDF2_ITERATIONS = 600_000;
const CHECK_TEXT = "tabkittool-vault-v1";
const te = new TextEncoder(), td = new TextDecoder();

export function toB64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export function fromB64(b64: string): Uint8Array<ArrayBuffer> {
  const s = atob(b64), out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export interface VaultParams { salt: string; iterations: number; check_iv: string; check_ct: string }
export interface Sealed { iv: string; ct: string }

export class WrongPassphrase extends Error {
  constructor() { super("That passphrase doesn't match. Check it and try again."); }
}

export async function deriveKey(passphrase: string, saltB64: string, iterations: number): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", te.encode(passphrase.normalize("NFC")), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: fromB64(saltB64), iterations },
    base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"],
  );
}

export async function seal(key: CryptoKey, value: unknown, aad: string): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: te.encode(aad) }, key, te.encode(JSON.stringify(value)));
  return { iv: toB64(iv), ct: toB64(new Uint8Array(ct)) };
}

export async function open<T>(key: CryptoKey, sealed: Sealed, aad: string): Promise<T> {
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64(sealed.iv), additionalData: te.encode(aad) }, key, fromB64(sealed.ct));
  return JSON.parse(td.decode(pt)) as T;
}

const checkAad = (userId: string) => `${userId}:vault`;
export const entryAad = (userId: string, id: string) => `${userId}:${id}`;

/** A new vault for this user: fresh salt, key and check value. */
export async function createVault(userId: string, passphrase: string, iterations = PBKDF2_ITERATIONS) {
  const salt = toB64(crypto.getRandomValues(new Uint8Array(16)));
  const key = await deriveKey(passphrase, salt, iterations);
  const check = await seal(key, CHECK_TEXT, checkAad(userId));
  const params: VaultParams = { salt, iterations, check_iv: check.iv, check_ct: check.ct };
  return { key, params };
}

/** Unlock an existing vault; throws WrongPassphrase if the passphrase is wrong. */
export async function unlockVault(userId: string, passphrase: string, params: VaultParams): Promise<CryptoKey> {
  const key = await deriveKey(passphrase, params.salt, params.iterations);
  if (!(await checkKey(userId, key, params))) throw new WrongPassphrase();
  return key;
}

export async function checkKey(userId: string, key: CryptoKey, params: VaultParams): Promise<boolean> {
  try { return (await open<string>(key, { iv: params.check_iv, ct: params.check_ct }, checkAad(userId))) === CHECK_TEXT; }
  catch { return false; }
}

/** Rough passphrase strength, 0–4, for the meter. Long passphrases beat clever ones. */
export function passphraseScore(p: string): number {
  if (!p) return 0;
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(p)).length;
  const words = p.trim().split(/\s+/).length;
  let s = p.length >= 20 || (words >= 4 && p.length >= 16) ? 4 : p.length >= 14 ? 3 : p.length >= 10 ? 2 : p.length >= 8 ? 1 : 0;
  if (s < 4 && kinds >= 3 && p.length >= 10) s++;
  return Math.min(4, s);
}

/* ---------- "Remember on this device": the CryptoKey object in IndexedDB ---------- */

const DB = "tabkittool", STORE = "keys";
function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise<T>((resolve, reject) => {
    const r = run(d.transaction(STORE, mode).objectStore(STORE));
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  }).finally(() => d.close());
}
export const rememberKey = (userId: string, key: CryptoKey) => tx("readwrite", (s) => s.put(key, userId)).then(() => undefined, () => undefined);
export const recallKey = (userId: string) => tx<CryptoKey | undefined>("readonly", (s) => s.get(userId)).catch(() => undefined);
export const forgetKey = (userId: string) => tx("readwrite", (s) => s.delete(userId)).then(() => undefined, () => undefined);
