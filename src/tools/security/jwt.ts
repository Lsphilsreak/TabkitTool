/**
 * JWT decode, claim helpers, signature verification (WebCrypto) and HS* signing (@noble/hashes).
 * Pure apart from crypto.subtle, which exists in browsers and in Node, so all of it is unit-tested.
 */
import { hmac } from "@noble/hashes/hmac.js";
import { sha256, sha384, sha512 } from "@noble/hashes/sha2.js";
import { b64ToBytes, bytesToB64, utf8Decode, utf8Encode } from "../../lib/bytes";
import { inspect, publicKeyOf } from "./x509";
import { local, relative, utc, validity, type Validity } from "./fmt";

/* ---------- decoding ---------- */

export interface DecodedJwt {
  /** the three Base64URL parts */
  parts: [string, string, string];
  header: Record<string, unknown>;
  payload: unknown;
  /** true when the payload is a JSON object (a normal JWT) */
  payloadIsJson: boolean;
  headerText: string;
  payloadText: string;
  alg: string;
  signature: Uint8Array;
}

/** Removes "Authorization: Bearer", quotes and whitespace around a pasted token. */
export function cleanToken(text: string): string {
  return text.trim().replace(/^authorization\s*:\s*/i, "").replace(/^bearer\s+/i, "").replace(/^["'`]|["'`,;]+$/g, "").replace(/\s+/g, "");
}

function b64url(part: string, what: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]*$/.test(part)) {
    const bad = part.match(/[^A-Za-z0-9_-]/)![0];
    throw new Error(`The ${what} contains "${bad}", which is not allowed in Base64URL.`);
  }
  try { return b64ToBytes(part); } catch { throw new Error(`The ${what} is not valid Base64URL (wrong length).`); }
}

/** Finds the first JSON syntax error: [position, message]. Only called after JSON.parse failed. */
export function findJsonError(t: string): [number, string] {
  let i = 0;
  const ws = () => { while (i < t.length && " \t\n\r".includes(t[i])) i++; };
  const fail = (msg: string): never => { throw [i, msg]; };
  const show = () => (i >= t.length ? "unexpected end of text" : `unexpected ${JSON.stringify(t[i])}`);
  const value = (): void => {
    ws();
    const c = t[i];
    if (c === "{") {
      i++; ws();
      if (t[i] === "}") { i++; return; }
      for (;;) {
        ws();
        if (t[i] !== '"') fail(show() + ", expected a property name in double quotes");
        str(); ws();
        if (t[i] !== ":") fail(show() + ", expected ':'");
        i++; value(); ws();
        if (t[i] === ",") { i++; continue; }
        if (t[i] === "}") { i++; return; }
        fail(show() + ", expected ',' or '}'");
      }
    }
    if (c === "[") {
      i++; ws();
      if (t[i] === "]") { i++; return; }
      for (;;) {
        value(); ws();
        if (t[i] === ",") { i++; continue; }
        if (t[i] === "]") { i++; return; }
        fail(show() + ", expected ',' or ']'");
      }
    }
    if (c === '"') return str();
    const m = /^(-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?|true|false|null)/.exec(t.slice(i, i + 400));
    if (m) { i += m[0].length; return; }
    fail(show());
  };
  const str = () => {
    i++;
    while (i < t.length && t[i] !== '"') {
      if (t[i] === "\\") { i++; if (!/["\\/bfnrtu]/.test(t[i] ?? "")) fail("bad escape in string"); }
      else if (t[i] < " ") fail("line break or control character inside a string");
      i++;
    }
    if (i >= t.length) fail("string is not closed");
    i++;
  };
  try {
    value(); ws();
    if (i < t.length) fail(show() + " after the end of the JSON");
  } catch (e) {
    if (Array.isArray(e)) return e as [number, string];
    throw e;
  }
  return [0, "invalid JSON"];
}

/** Human message with line and column for a JSON.parse error. */
export function jsonError(text: string, _e?: unknown): string {
  const [pos, msg] = findJsonError(text);
  const before = text.slice(0, pos).split("\n");
  return `Line ${before.length}, column ${before[before.length - 1].length + 1}: ${msg}`;
}

export function decodeJwt(text: string): DecodedJwt {
  const token = cleanToken(text);
  if (!token) throw new Error("Paste a JWT.");
  const parts = token.split(".");
  if (parts.length === 5) throw new Error("This is an encrypted JWT (JWE, 5 parts). It cannot be read without the private key.");
  if (parts.length !== 3) throw new Error(`A JWT has 3 parts separated by dots; this text has ${parts.length}.`);
  const [h, p, s] = parts as [string, string, string];
  if (!h) throw new Error("The header (part 1) is empty.");
  const hBytes = b64url(h, "header (part 1)");
  const pBytes = b64url(p, "payload (part 2)");
  const signature = b64url(s, "signature (part 3)");
  let hText: string;
  try { hText = utf8Decode(hBytes, true); } catch { throw new Error("The header (part 1) is not UTF-8 text."); }
  let header: unknown;
  try { header = JSON.parse(hText); } catch (e) { throw new Error("The header (part 1) is not JSON. " + jsonError(hText, e)); }
  if (!header || typeof header !== "object" || Array.isArray(header)) throw new Error("The header (part 1) must be a JSON object.");
  const hdr = header as Record<string, unknown>;
  if (typeof hdr.alg !== "string") throw new Error('The header has no "alg" field, so this is not a JWT.');
  let payload: unknown = null;
  let payloadText: string;
  let payloadIsJson = false;
  try {
    payloadText = utf8Decode(pBytes, true);
    try {
      payload = JSON.parse(payloadText);
      payloadIsJson = Boolean(payload) && typeof payload === "object" && !Array.isArray(payload);
      payloadText = JSON.stringify(payload, null, 2);
    } catch { /* not JSON: plain JWS payload */ }
  } catch {
    payloadText = `(${pBytes.length} bytes of binary data)`;
  }
  return { parts: [h, p, s], header: hdr, payload, payloadIsJson, headerText: JSON.stringify(hdr, null, 2), payloadText, alg: hdr.alg, signature };
}

/* ---------- claims ---------- */

export const CLAIM_LABELS: Record<string, string> = {
  iss: "Issuer", sub: "Subject", aud: "Audience", exp: "Expires", nbf: "Not before", iat: "Issued at", jti: "JWT ID",
  azp: "Authorized party", scope: "Scope", scp: "Scopes", auth_time: "Authenticated at", nonce: "Nonce", sid: "Session ID",
  name: "Name", email: "Email", email_verified: "Email verified", preferred_username: "Username", given_name: "Given name",
  family_name: "Family name", roles: "Roles", groups: "Groups", client_id: "Client ID", tid: "Tenant ID", oid: "Object ID",
  upn: "User principal name", amr: "Auth methods", acr: "Auth context", at_hash: "Access token hash", c_hash: "Code hash",
  updated_at: "Updated at", typ: "Type", cnf: "Confirmation", realm_access: "Realm access", resource_access: "Resource access",
  phone_number: "Phone", locale: "Locale", session_state: "Session state",
};

const TIME_CLAIMS = new Set(["exp", "nbf", "iat", "auth_time", "updated_at"]);
const ORDER = ["iss", "sub", "aud", "exp", "nbf", "iat", "jti"];

export interface Claim {
  key: string;
  label: string;
  /** value as compact text */
  text: string;
  time?: { utc: string; local: string; relative: string };
}

export function claims(payload: unknown, nowMs: number): Claim[] {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return [];
  const obj = payload as Record<string, unknown>;
  const keys = [...ORDER.filter((k) => k in obj), ...Object.keys(obj).filter((k) => !ORDER.includes(k))];
  return keys.map((key) => {
    const v = obj[key];
    const c: Claim = { key, label: CLAIM_LABELS[key] ?? "", text: typeof v === "string" ? v : JSON.stringify(v) };
    if (TIME_CLAIMS.has(key) && typeof v === "number" && isFinite(v)) {
      const d = new Date(v * 1000);
      c.time = { utc: utc(d), local: local(d), relative: relative(d.getTime(), nowMs) };
    }
    return c;
  });
}

export interface TimeStatus { status: Validity | "no-exp"; note: string }

/** Valid / Expired / Not yet valid, from exp and nbf. */
export function timeStatus(payload: unknown, nowMs: number): TimeStatus {
  const obj = (payload && typeof payload === "object" ? payload : {}) as Record<string, unknown>;
  const exp = typeof obj.exp === "number" ? obj.exp * 1000 : null;
  const nbf = typeof obj.nbf === "number" ? obj.nbf * 1000 : null;
  const v = validity(nbf, exp, nowMs);
  if (v === "not-yet") return { status: v, note: `not valid yet, starts ${relative(nbf!, nowMs)}` };
  if (v === "expired") return { status: v, note: `expired ${relative(exp!, nowMs)}` };
  if (exp == null) return { status: "no-exp", note: "no expiry" };
  return { status: v, note: `expires ${relative(exp, nowMs)}` };
}

/* ---------- algorithms ---------- */

export type AlgFamily = "HS" | "RS" | "PS" | "ES" | "EdDSA" | "none" | "unknown";

export function algFamily(alg: string): AlgFamily {
  if (/^HS(256|384|512)$/.test(alg)) return "HS";
  if (/^RS(256|384|512)$/.test(alg)) return "RS";
  if (/^PS(256|384|512)$/.test(alg)) return "PS";
  if (/^ES(256|384|512)$/.test(alg)) return "ES";
  if (alg === "EdDSA" || alg === "Ed25519") return "EdDSA";
  if (alg.toLowerCase() === "none") return "none";
  return "unknown";
}

const hashOf = (alg: string) => `SHA-${alg.slice(2)}`;
const CURVE_OF: Record<string, string> = { ES256: "P-256", ES384: "P-384", ES512: "P-521" };
const SIG_LEN: Record<string, number> = { ES256: 64, ES384: 96, ES512: 132 };

/* ---------- key input ---------- */

export type SecretFormat = "text" | "base64" | "hex";

export function secretBytes(secret: string, format: SecretFormat): Uint8Array {
  if (format === "text") return utf8Encode(secret);
  if (format === "hex") {
    const s = secret.replace(/\s|0x/gi, "");
    if (s.length % 2 || /[^0-9a-f]/i.test(s)) throw new Error("The secret is not valid hex.");
    return Uint8Array.from(s.match(/../g) ?? [], (x) => parseInt(x, 16));
  }
  try { return b64ToBytes(secret.trim()); } catch { throw new Error("The secret is not valid Base64."); }
}

type Jwk = JsonWebKey & { kid?: string };

/** A public key given as PEM, Base64 SPKI, certificate, JWK or JWKS. */
export function readPublicKey(text: string, kid: unknown): { jwk?: Jwk; spki?: Uint8Array; note?: string } {
  const t = text.trim();
  if (t.startsWith("{") || t.startsWith("[")) {
    let j: unknown;
    try { j = JSON.parse(t); } catch (e) { throw new Error("The key looks like JSON but does not parse. " + jsonError(t, e)); }
    let list: Jwk[] = Array.isArray(j) ? (j as Jwk[]) : (j as { keys?: Jwk[] }).keys ?? [j as Jwk];
    if (!list.length) throw new Error("The JWK set has no keys.");
    let note: string | undefined;
    if (list.length > 1) {
      const byKid = typeof kid === "string" ? list.filter((k) => k.kid === kid) : [];
      if (byKid.length) { list = byKid; note = `Used the key with kid "${kid}" from the set.`; }
      else note = `No key in the set has kid ${typeof kid === "string" ? `"${kid}"` : "(token has none)"}; used the first one.`;
    }
    const k = list[0];
    if (!k || typeof k !== "object" || !k.kty) throw new Error('The JWK has no "kty" field.');
    // keep only public fields, so a private JWK also works and usage flags do not get in the way
    const pub: Jwk = k.kty === "RSA" ? { kty: "RSA", n: k.n, e: k.e } : k.kty === "EC" ? { kty: "EC", crv: k.crv, x: k.x, y: k.y } : k.kty === "OKP" ? { kty: "OKP", crv: k.crv, x: k.x } : { ...k };
    return { jwk: pub, note };
  }
  const { blocks, error } = inspect(t);
  if (error) throw new Error(error);
  const b = blocks[0];
  if (!b) throw new Error("Paste a public key.");
  if (b.error) throw new Error(b.error);
  const pk = publicKeyOf(b);
  if (!pk) throw new Error(b.kind === "encrypted-key" ? "This private key is password-protected." : "Could not find a public key in this block.");
  const spki = b64ToBytes(pk.b64);
  const note = b.kind === "certificate" ? "Used the public key from the certificate." : b.kind === "private-key" ? "Used the public half of this private key." : undefined;
  return { spki, note };
}

/** JWS ECDSA signatures are raw r||s. Some libraries emit DER instead; convert that. */
export function ecdsaDerToRaw(sig: Uint8Array, size: number): Uint8Array | null {
  if (sig[0] !== 0x30) return null;
  let p = 2;
  if (sig[1] & 0x80) p = 2 + (sig[1] & 0x7f);
  const out = new Uint8Array(size * 2);
  for (let i = 0; i < 2; i++) {
    if (sig[p] !== 0x02) return null;
    let len = sig[p + 1];
    let start = p + 2;
    p = start + len;
    while (len > size && sig[start] === 0) { start++; len--; }
    if (len > size) return null;
    out.set(sig.subarray(start, start + len), (i + 1) * size - len);
  }
  return p === sig.length ? out : null;
}

/* ---------- verification ---------- */

export type VerifyState = "verified" | "invalid" | "unchecked" | "error";
export interface VerifyResult { state: VerifyState; message: string; note?: string }

const subtle = () => {
  if (!globalThis.crypto?.subtle) throw new Error("WebCrypto is not available in this browser.");
  return globalThis.crypto.subtle;
};

/** Verifies the signature of a decoded JWT. `key` is a secret (HS*) or a public key (RS/PS/ES/EdDSA). */
export async function verifyJwt(d: DecodedJwt, key: string, secretFormat: SecretFormat = "text"): Promise<VerifyResult> {
  const alg = d.alg;
  const fam = algFamily(alg);
  if (fam === "none") return { state: "unchecked", message: d.signature.length ? 'The header says "alg": "none" but a signature is present.' : 'Unsigned token ("alg": "none"). Anyone can change it; never accept it on a server.' };
  if (fam === "unknown") return { state: "error", message: `Algorithm ${alg} is not supported for verification.` };
  if (!key.trim()) return { state: "unchecked", message: fam === "HS" ? "Enter the secret to check the signature." : "Paste the public key to check the signature." };
  const data = utf8Encode(d.parts[0] + "." + d.parts[1]);
  try {
    const s = subtle();
    if (fam === "HS") {
      const raw = secretBytes(key, secretFormat);
      if (!raw.length) return { state: "unchecked", message: "Enter the secret to check the signature." };
      const k = await s.importKey("raw", raw as BufferSource, { name: "HMAC", hash: hashOf(alg) }, false, ["verify"]);
      const ok = await s.verify("HMAC", k, d.signature as BufferSource, data as BufferSource);
      const weak = raw.length * 8 < +alg.slice(2) ? ` The secret is ${raw.length * 8} bits; ${alg} should use at least ${alg.slice(2)}.` : "";
      return ok ? { state: "verified", message: "Signature verified with this secret.", note: weak || undefined }
        : { state: "invalid", message: "Invalid signature: this secret does not match." + (secretFormat === "text" && /^[A-Za-z0-9+/_-]{20,}={0,2}$/.test(key.trim()) ? " If the secret is Base64-encoded, switch the secret format to Base64." : "") };
    }
    const { jwk, spki, note } = readPublicKey(key, d.header.kid);
    if (jwk?.kty === "oct") return { state: "error", message: "This JWK is a symmetric (oct) key, but the token uses " + alg + "." };
    let importAlg: RsaHashedImportParams | EcKeyImportParams | Algorithm;
    let verifyAlg: AlgorithmIdentifier | RsaPssParams | EcdsaParams;
    let sig = d.signature;
    let extra = "";
    if (fam === "RS") { importAlg = { name: "RSASSA-PKCS1-v1_5", hash: hashOf(alg) }; verifyAlg = "RSASSA-PKCS1-v1_5"; }
    else if (fam === "PS") { importAlg = { name: "RSA-PSS", hash: hashOf(alg) }; verifyAlg = { name: "RSA-PSS", saltLength: +alg.slice(2) / 8 }; }
    else if (fam === "ES") {
      importAlg = { name: "ECDSA", namedCurve: CURVE_OF[alg] };
      verifyAlg = { name: "ECDSA", hash: hashOf(alg) };
      if (sig.length !== SIG_LEN[alg]) {
        const raw = ecdsaDerToRaw(sig, SIG_LEN[alg] / 2);
        if (!raw) return { state: "invalid", message: `Invalid signature: ${alg} signatures are ${SIG_LEN[alg]} bytes (raw r||s), this one is ${sig.length}.` };
        sig = raw;
        extra = " The signature was DER-encoded, which JWS does not allow; many libraries will reject it.";
      }
    } else { importAlg = { name: "Ed25519" }; verifyAlg = "Ed25519"; }
    let k: CryptoKey;
    try {
      k = jwk ? await s.importKey("jwk", jwk, importAlg, false, ["verify"]) : await s.importKey("spki", spki as BufferSource, importAlg, false, ["verify"]);
    } catch (e) {
      const kind = fam === "ES" ? `an EC ${CURVE_OF[alg]} key` : fam === "EdDSA" ? "an Ed25519 key" : "an RSA key";
      return { state: "error", message: `This key cannot verify ${alg}: it needs ${kind}. (${(e as Error).message || (e as Error).name})` };
    }
    const ok = await s.verify(verifyAlg, k, sig as BufferSource, data as BufferSource);
    return ok ? { state: "verified", message: "Signature verified with this public key." + extra, note }
      : { state: "invalid", message: "Invalid signature: this public key did not sign this token.", note };
  } catch (e) {
    return { state: "error", message: (e as Error).message };
  }
}

/* ---------- encoding ---------- */

export type SignAlg = "HS256" | "HS384" | "HS512" | "none";
const HASHES = { HS256: sha256, HS384: sha384, HS512: sha512 };

const b64u = (b: Uint8Array) => bytesToB64(b, true);

/** Builds a token from header and payload JSON text. Throws with "Header: Line 2, column 3: ..." style messages. */
export function signJwt(headerText: string, payloadText: string, alg: SignAlg, secret: Uint8Array): string {
  let header: Record<string, unknown>;
  try { header = JSON.parse(headerText); } catch (e) { throw new Error("Header: " + jsonError(headerText, e)); }
  if (!header || typeof header !== "object" || Array.isArray(header)) throw new Error("Header: must be a JSON object.");
  let payload: unknown;
  try { payload = JSON.parse(payloadText); } catch (e) { throw new Error("Payload: " + jsonError(payloadText, e)); }
  header = { ...header, alg };
  const input = b64u(utf8Encode(JSON.stringify(header))) + "." + b64u(utf8Encode(JSON.stringify(payload)));
  if (alg === "none") return input + ".";
  return input + "." + b64u(hmac(HASHES[alg], secret, utf8Encode(input)));
}

/* ---------- home page detection ---------- */

export function detectJwt(text: string, nowMs = Date.now()): { score: number; note: string } | null {
  if (text.length > 20000) return null;
  const t = cleanToken(text);
  if (!/^eyJ[A-Za-z0-9_-]*\.[A-Za-z0-9_-]*\.[A-Za-z0-9_-]*$/.test(t)) return null;
  try {
    const d = decodeJwt(t);
    const what = algFamily(d.alg) === "none" ? "Unsigned JWT (alg none)" : `JWT signed with ${d.alg}`;
    const ts = d.payloadIsJson ? timeStatus(d.payload, nowMs) : null;
    return { score: 0.95, note: ts ? `${what}, ${ts.note}` : what };
  } catch { return null; }
}
