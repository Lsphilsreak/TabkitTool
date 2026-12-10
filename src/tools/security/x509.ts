/**
 * X.509 certificates, CSRs, public and private keys: reads PEM / DER into plain objects for the
 * PEM & cert inspector. Pure TypeScript on top of lib/asn1.ts; runs in the browser and in Node tests.
 */
import { bytesToBigInt, decodeOid, parseDer, toPem, value, type Asn1 } from "../../lib/asn1";
import { b64ToBytes, bytesToB64, bytesToHex, hexToBytes } from "../../lib/bytes";
import { publicKeyDer } from "../../lib/rsa";
import { sha1 } from "@noble/hashes/legacy.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bitStringBytes, concat, kids, parseWhole, tlv } from "./der";
import { colonHex } from "./fmt";
import { ATTR_LABEL, CURVES, OID_NAMES, oidName } from "./oids";

/* ---------- small readers ---------- */

const oidOf = (der: Uint8Array, n: Asn1 | undefined) => (n && n.tag === 0x06 ? decodeOid(value(der, n)) : "");

function decodeString(der: Uint8Array, n: Asn1): string {
  const v = value(der, n);
  switch (n.tag) {
    case 0x0c: return new TextDecoder("utf-8").decode(v); // UTF8String
    case 0x1e: { // BMPString, UTF-16BE
      let s = "";
      for (let i = 0; i + 1 < v.length; i += 2) s += String.fromCharCode((v[i] << 8) | v[i + 1]);
      return s;
    }
    case 0x1c: { // UniversalString, UTF-32BE
      let s = "";
      for (let i = 0; i + 3 < v.length; i += 4) s += String.fromCodePoint(((v[i] << 24) | (v[i + 1] << 16) | (v[i + 2] << 8) | v[i + 3]) >>> 0);
      return s;
    }
    case 0x13: case 0x16: case 0x14: case 0x1a: case 0x12: case 0x15: case 0x19: case 0x1b:
      return Array.from(v, (b) => String.fromCharCode(b)).join(""); // Printable, IA5, T61 (latin-1), Visible...
    default:
      return "#" + bytesToHex(v);
  }
}

/** UTCTime or GeneralizedTime to a Date. */
export function parseTime(der: Uint8Array, n: Asn1): Date {
  const s = Array.from(value(der, n), (b) => String.fromCharCode(b)).join("");
  const m = n.tag === 0x17
    ? /^(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?(Z|[+-]\d{4})$/.exec(s)
    : /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})?(\d{2})?(?:\.\d+)?(Z|[+-]\d{4})?$/.exec(s);
  if (!m) return new Date(NaN);
  let year = +m[1];
  if (n.tag === 0x17) year += year < 50 ? 2000 : 1900;
  let t = Date.UTC(year, +m[2] - 1, +m[3], +m[4], +(m[5] ?? 0), +(m[6] ?? 0));
  if (m[7] && m[7] !== "Z") t -= (m[7][0] === "-" ? -1 : 1) * (+m[7].slice(1, 3) * 60 + +m[7].slice(3, 5)) * 60000;
  return new Date(t);
}

/* ---------- names ---------- */

export interface NameAttr { oid: string; short: string; label: string; value: string }

export function parseName(der: Uint8Array, n: Asn1): NameAttr[] {
  const out: NameAttr[] = [];
  for (const set of kids(n)) {
    for (const atv of kids(set)) {
      const [o, v] = kids(atv);
      const oid = oidOf(der, o);
      const short = OID_NAMES[oid] ?? oid;
      out.push({ oid, short, label: ATTR_LABEL[short] ?? short, value: v ? decodeString(der, v) : "" });
    }
  }
  return out;
}

/** "CN=test.example, O=Test" in the order the certificate stores it (as OpenSSL prints it). */
export const nameString = (attrs: NameAttr[]) => attrs.map((a) => `${a.short}=${a.value}`).join(", ");

/** The most useful single label: CN, else O, else the whole name. */
export function shortName(attrs: NameAttr[]): string {
  return attrs.find((a) => a.short === "CN")?.value ?? attrs.find((a) => a.short === "O")?.value ?? (nameString(attrs) || "(empty name)");
}

/* ---------- public keys ---------- */

export interface KeyInfo {
  /** "RSA", "EC", "Ed25519", ... */
  type: string;
  /** "RSA 2048 bits", "EC P-256" */
  summary: string;
  bits: number | null;
  curve?: string;
  /** RSA public exponent */
  exponent?: bigint;
  /** the public key as X.509 SubjectPublicKeyInfo, when known */
  spki: Uint8Array | null;
}

const bitLen = (b: Uint8Array) => {
  let i = 0;
  while (i < b.length && b[i] === 0) i++;
  return i === b.length ? 0 : (b.length - i - 1) * 8 + (32 - Math.clz32(b[i]));
};

function rsaInfo(n: bigint, e: bigint, spki: Uint8Array | null): KeyInfo {
  const bits = n.toString(2).length;
  return { type: "RSA", summary: `RSA ${bits} bits`, bits, exponent: e, spki };
}

function curveInfo(curveOid: string): { curve: string; bits: number | null } {
  const c = CURVES[curveOid];
  return c ? { curve: c.name, bits: c.bits } : { curve: curveOid ? oidName(curveOid) : "explicit parameters", bits: null };
}

/** Reads a SubjectPublicKeyInfo node. */
export function parseSpki(der: Uint8Array, n: Asn1): KeyInfo {
  const [alg, bits] = kids(n);
  const [algOid, params] = kids(alg);
  const oid = oidOf(der, algOid);
  const spki = der.slice(n.offset, n.end);
  if (!bits || bits.tag !== 0x03) throw new Error("The public key is missing its BIT STRING.");
  const keyBytes = bitStringBytes(der, bits);
  if (oid === "1.2.840.113549.1.1.1" || oid === "1.2.840.113549.1.1.10") {
    const inner = parseDer(keyBytes);
    const [nn, ee] = kids(inner);
    const info = rsaInfo(bytesToBigInt(value(keyBytes, nn)), bytesToBigInt(value(keyBytes, ee)), spki);
    if (oid !== "1.2.840.113549.1.1.1") { info.type = "RSA-PSS"; info.summary = `RSA-PSS ${info.bits} bits`; }
    return info;
  }
  if (oid === "1.2.840.10045.2.1") {
    const c = curveInfo(oidOf(der, params));
    return { type: "EC", summary: `EC ${c.curve}`, bits: c.bits, curve: c.curve, spki };
  }
  const fixed: Record<string, number> = { "1.3.101.112": 256, "1.3.101.113": 456, "1.3.101.110": 255, "1.3.101.111": 448 };
  if (fixed[oid]) return { type: oidName(oid), summary: oidName(oid), bits: fixed[oid], spki };
  if (oid === "1.2.840.10040.4.1") {
    const p = kids(params)[0];
    const pBits = p ? bitLen(value(der, p)) : null;
    return { type: "DSA", summary: `DSA ${pBits ?? "?"} bits`, bits: pBits, spki };
  }
  return { type: oidName(oid), summary: oidName(oid), bits: null, spki };
}

/** EC SubjectPublicKeyInfo from a curve OID (DER of the OID node) and the public point. */
function ecSpki(curveOidNode: Uint8Array, point: Uint8Array): Uint8Array {
  const ecOid = Uint8Array.of(0x06, 0x07, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x02, 0x01);
  return tlv(0x30, concat(tlv(0x30, concat(ecOid, curveOidNode)), tlv(0x03, concat(Uint8Array.of(0), point))));
}

/* ---------- extensions ---------- */

export interface Extension { oid: string; name: string; critical: boolean; /** extnValue contents (DER) */ der: Uint8Array; /** readable text, when known */ text: string[] }

const KEY_USAGE = ["digitalSignature", "nonRepudiation", "keyEncipherment", "dataEncipherment", "keyAgreement", "keyCertSign", "cRLSign", "encipherOnly", "decipherOnly"];

function bitNames(der: Uint8Array, n: Asn1, names: string[]): string[] {
  const v = bitStringBytes(der, n);
  return names.filter((_, i) => (v[i >> 3] ?? 0) & (0x80 >> (i & 7)));
}

function ipText(b: Uint8Array): string {
  if (b.length === 4) return Array.from(b).join(".");
  if (b.length === 16) {
    const g: string[] = [];
    for (let i = 0; i < 16; i += 2) g.push(((b[i] << 8) | b[i + 1]).toString(16));
    // compress the longest run of zero groups (RFC 5952)
    let best = -1, bestLen = 1;
    for (let i = 0; i < 8; i++) {
      let j = i;
      while (j < 8 && g[j] === "0") j++;
      if (j - i > bestLen) { best = i; bestLen = j - i; }
    }
    if (best < 0) return g.join(":");
    return g.slice(0, best).join(":") + "::" + g.slice(best + bestLen).join(":");
  }
  if (b.length === 8 || b.length === 32) return ipText(b.subarray(0, b.length / 2)) + "/" + ipText(b.subarray(b.length / 2));
  return bytesToHex(b);
}

/** GeneralName as "DNS:example.com", "IP:10.0.0.1", "email:a@b", "URI:http://..." */
export function generalName(der: Uint8Array, n: Asn1): string {
  const ascii = () => Array.from(value(der, n), (b) => String.fromCharCode(b)).join("");
  if (n.cls !== "context") return "#" + bytesToHex(der.subarray(n.offset, n.end));
  switch (n.num) {
    case 0: {
      const [o, v] = kids(n);
      const inner = kids(v)[0];
      const oid = oidOf(der, o);
      const label = oid === "1.3.6.1.4.1.311.20.2.3" ? "UPN" : "othername:" + oidName(oid);
      return `${label}:${inner ? decodeString(der, inner) : ""}`;
    }
    case 1: return "email:" + ascii();
    case 2: return "DNS:" + ascii();
    case 4: return "DirName:" + nameString(parseName(der, kids(n)[0] ?? n));
    case 6: return "URI:" + ascii();
    case 7: return "IP:" + ipText(value(der, n));
    case 8: return "RID:" + decodeOid(value(der, n));
    default: return `[${n.num}]:` + bytesToHex(value(der, n));
  }
}

/** Every URI found anywhere inside a node (CRL distribution points, AIA). */
function uris(der: Uint8Array, n: Asn1, out: string[] = []): string[] {
  if (n.cls === "context" && n.num === 6 && !n.constructed) out.push(generalName(der, n).slice(4));
  for (const c of kids(n)) uris(der, c, out);
  return out;
}

export interface BasicConstraints { ca: boolean; pathLen: number | null }

export interface ExtSummary {
  san: string[];
  keyUsage: string[] | null;
  extKeyUsage: string[] | null;
  basicConstraints: BasicConstraints | null;
  ski: string | null;
  aki: string | null;
  extensions: Extension[];
}

export function parseExtensions(der: Uint8Array, seq: Asn1 | undefined): ExtSummary {
  const out: ExtSummary = { san: [], keyUsage: null, extKeyUsage: null, basicConstraints: null, ski: null, aki: null, extensions: [] };
  for (const ext of kids(seq)) {
    const c = kids(ext);
    const oid = oidOf(der, c[0]);
    const critical = c[1]?.tag === 0x01 ? der[c[1].start] !== 0 : false;
    const octet = c[c.length - 1];
    const v = value(der, octet);
    const e: Extension = { oid, name: oidName(oid), critical, der: v, text: [] };
    try {
      const inner = parseDer(v);
      switch (oid) {
        case "2.5.29.17": case "2.5.29.18":
          e.text = kids(inner).map((g) => generalName(v, g));
          if (oid === "2.5.29.17") out.san = e.text;
          break;
        case "2.5.29.15":
          e.text = out.keyUsage = bitNames(v, inner, KEY_USAGE);
          break;
        case "2.5.29.37":
          e.text = out.extKeyUsage = kids(inner).map((o) => oidName(oidOf(v, o)));
          break;
        case "2.5.29.19": {
          const [a, b] = kids(inner);
          const ca = a?.tag === 0x01 ? v[a.start] !== 0 : false;
          const p = a?.tag === 0x02 ? a : b?.tag === 0x02 ? b : null;
          out.basicConstraints = { ca, pathLen: p ? Number(bytesToBigInt(value(v, p))) : null };
          e.text = [`CA: ${ca ? "true" : "false"}` + (p ? `, path length ${out.basicConstraints.pathLen}` : "")];
          break;
        }
        case "2.5.29.14":
          e.text = [out.ski = colonHex(value(v, inner))];
          break;
        case "2.5.29.35": {
          const id = kids(inner).find((k) => k.cls === "context" && k.num === 0);
          if (id) e.text = [out.aki = colonHex(value(v, id))];
          break;
        }
        case "1.3.6.1.5.5.7.1.1":
          e.text = kids(inner).map((ad) => `${oidName(oidOf(v, kids(ad)[0]))}: ${kids(ad)[1] ? generalName(v, kids(ad)[1]) : ""}`);
          break;
        case "2.5.29.31":
          e.text = uris(v, inner);
          break;
        case "2.5.29.32":
          e.text = kids(inner).map((pi) => oidName(oidOf(v, kids(pi)[0])));
          break;
      }
    } catch { /* unknown or malformed extension: shown as raw DER */ }
    out.extensions.push(e);
  }
  return out;
}

/* ---------- certificates ---------- */

export interface Certificate extends ExtSummary {
  version: number;
  serialHex: string;
  sigAlg: string;
  subject: NameAttr[];
  issuer: NameAttr[];
  notBefore: Date;
  notAfter: Date;
  key: KeyInfo;
  selfSigned: boolean;
  sha1: string;
  sha256: string;
  /** hex of the raw subject / issuer DER, for chain matching */
  subjectId: string;
  issuerId: string;
}

export function parseCertificate(der: Uint8Array): Certificate {
  const top = parseWhole(der);
  const [tbs, sigAlg] = kids(top);
  if (top.tag !== 0x30 || tbs?.tag !== 0x30 || sigAlg?.tag !== 0x30) throw new Error("Not an X.509 certificate.");
  const t = kids(tbs);
  let i = 0;
  let version = 1;
  if (t[0]?.cls === "context" && t[0].num === 0) { version = Number(bytesToBigInt(value(der, kids(t[0])[0]))) + 1; i++; }
  const [serial, , issuer, validity, subject, spki] = t.slice(i);
  if (serial?.tag !== 0x02 || issuer?.tag !== 0x30 || validity?.tag !== 0x30 || subject?.tag !== 0x30 || spki?.tag !== 0x30) throw new Error("Not an X.509 certificate (unexpected TBSCertificate layout).");
  const extWrap = t.slice(i + 6).find((n) => n.cls === "context" && n.num === 3);
  const ext = parseExtensions(der, kids(extWrap)[0]);
  const [nb, na] = kids(validity);
  const subjectId = bytesToHex(der.subarray(subject.offset, subject.end));
  const issuerId = bytesToHex(der.subarray(issuer.offset, issuer.end));
  const selfSigned = subjectId === issuerId && (!ext.aki || !ext.ski || ext.aki === ext.ski);
  return {
    version,
    serialHex: colonHex(stripSign(value(der, serial))),
    sigAlg: oidName(oidOf(der, kids(sigAlg)[0])),
    subject: parseName(der, subject),
    issuer: parseName(der, issuer),
    notBefore: parseTime(der, nb),
    notAfter: parseTime(der, na),
    key: parseSpki(der, spki),
    selfSigned,
    sha1: colonHex(sha1(der)),
    sha256: colonHex(sha256(der)),
    subjectId,
    issuerId,
    ...ext,
  };
}

const stripSign = (b: Uint8Array) => (b.length > 1 && b[0] === 0 ? b.subarray(1) : b);

/* ---------- CSRs ---------- */

export interface Csr extends ExtSummary { subject: NameAttr[]; key: KeyInfo; sigAlg: string; challenge: boolean }

export function parseCsr(der: Uint8Array): Csr {
  const top = parseWhole(der);
  const [info, sigAlg] = kids(top);
  const [ver, subject, spki, attrs] = kids(info);
  if (ver?.tag !== 0x02 || subject?.tag !== 0x30 || spki?.tag !== 0x30) throw new Error("Not a certificate signing request.");
  let ext: ExtSummary = parseExtensions(der, undefined);
  let challenge = false;
  for (const a of kids(attrs)) {
    const oid = oidOf(der, kids(a)[0]);
    if (oid === "1.2.840.113549.1.9.14") ext = parseExtensions(der, kids(kids(a)[1])[0]);
    if (oid === "1.2.840.113549.1.9.7") challenge = true;
  }
  return { subject: parseName(der, subject), key: parseSpki(der, spki), sigAlg: oidName(oidOf(der, kids(sigAlg)[0])), challenge, ...ext };
}

/* ---------- private keys ---------- */

export interface PrivateKeyInfo extends KeyInfo { format: string }

function pkcs1Private(der: Uint8Array, seq: Asn1, format: string): PrivateKeyInfo {
  const ints = kids(seq).filter((c) => c.tag === 0x02).map((c) => bytesToBigInt(value(der, c)));
  if (ints.length < 9) throw new Error("Not an RSA private key.");
  const [, n, e] = ints;
  return { ...rsaInfo(n, e, publicKeyDer({ n, e })), format };
}

/** SEC1 ECPrivateKey (BEGIN EC PRIVATE KEY), optionally with the curve given from outside (PKCS#8). */
function sec1Private(der: Uint8Array, seq: Asn1, format: string, outerCurve?: Uint8Array): PrivateKeyInfo {
  const c = kids(seq);
  if (c[0]?.tag !== 0x02 || c[1]?.tag !== 0x04) throw new Error("Not an EC private key.");
  const params = c.find((k) => k.cls === "context" && k.num === 0);
  const pub = c.find((k) => k.cls === "context" && k.num === 1);
  const curveNode = params ? der.slice(kids(params)[0].offset, kids(params)[0].end) : outerCurve;
  const curveOid = curveNode && curveNode[0] === 0x06 ? decodeOid(curveNode.subarray(2)) : "";
  const ci = curveInfo(curveOid);
  const point = pub ? bitStringBytes(der, kids(pub)[0]) : null;
  const spki = point && curveNode ? ecSpki(curveNode, point) : null;
  return { type: "EC", summary: `EC ${ci.curve}`, bits: ci.bits, curve: ci.curve, spki, format };
}

export function parsePkcs8(der: Uint8Array): PrivateKeyInfo {
  const top = parseWhole(der);
  const [ver, alg, oct] = kids(top);
  if (ver?.tag !== 0x02 || alg?.tag !== 0x30 || oct?.tag !== 0x04) throw new Error("Not a PKCS#8 private key.");
  const [algOid, params] = kids(alg);
  const oid = oidOf(der, algOid);
  const inner = value(der, oct);
  const format = "PKCS#8";
  if (oid === "1.2.840.113549.1.1.1" || oid === "1.2.840.113549.1.1.10") {
    const k = pkcs1Private(inner, parseWhole(inner), format);
    if (oid !== "1.2.840.113549.1.1.1") { k.type = "RSA-PSS"; k.summary = `RSA-PSS ${k.bits} bits`; k.spki = null; }
    return k;
  }
  if (oid === "1.2.840.10045.2.1") {
    const curveNode = params?.tag === 0x06 ? der.slice(params.offset, params.end) : undefined;
    return sec1Private(inner, parseWhole(inner), format, curveNode);
  }
  const fixed: Record<string, number> = { "1.3.101.112": 256, "1.3.101.113": 456, "1.3.101.110": 255, "1.3.101.111": 448 };
  const name = oidName(oid);
  // v2 (RFC 5958) keys may carry the public key in [1]
  const pub = kids(top).find((k) => k.cls === "context" && k.num === 1);
  const spki = pub && fixed[oid] ? tlv(0x30, concat(tlv(0x30, der.slice(algOid.offset, algOid.end)), tlv(0x03, value(der, pub)))) : null;
  return { type: name, summary: name, bits: fixed[oid] ?? null, spki, format };
}

export interface EncryptedKeyInfo { scheme: string; details: string[] }

export function parseEncryptedPkcs8(der: Uint8Array): EncryptedKeyInfo {
  const top = parseWhole(der);
  const alg = kids(top)[0];
  const oid = oidOf(der, kids(alg)[0]);
  const details: string[] = [];
  if (oid === "1.2.840.113549.1.5.13") {
    const [kdf, enc] = kids(kids(alg)[1]);
    const kdfOid = oidOf(der, kids(kdf)[0]);
    const kdfParams = kids(kids(kdf)[1]);
    const iter = kdfParams.find((p, i) => i > 0 && p.tag === 0x02);
    const prf = kdfParams.find((p) => p.tag === 0x30);
    details.push(`Key derivation: ${oidName(kdfOid)}` + (iter ? `, ${Number(bytesToBigInt(value(der, iter))).toLocaleString("en-US")} iterations` : "") + (prf ? `, ${oidName(oidOf(der, kids(prf)[0]))}` : ""));
    details.push(`Cipher: ${oidName(oidOf(der, kids(enc)[0]))}`);
  }
  return { scheme: oidName(oid), details };
}

/* ---------- PEM blocks and the inspector entry point ---------- */

export type BlockKind = "certificate" | "csr" | "public-key" | "private-key" | "encrypted-key" | "crl" | "unknown";

export interface Block {
  /** PEM label, or "DER" for bare Base64 / hex */
  label: string;
  kind: BlockKind;
  der: Uint8Array;
  /** e.g. "X.509 SubjectPublicKeyInfo", "PKCS#1" */
  format?: string;
  cert?: Certificate;
  csr?: Csr;
  key?: KeyInfo;
  encrypted?: EncryptedKeyInfo;
  crl?: { issuer: NameAttr[]; thisUpdate: Date; nextUpdate: Date | null; revoked: number; sigAlg: string };
  /** problems reading this block (the ASN.1 tree may still work) */
  error?: string;
  /** line number of the BEGIN line (1-based), for messages */
  line: number;
}

function readBlock(label: string, der: Uint8Array, line: number, legacyEncrypted = false): Block {
  const b: Block = { label, kind: "unknown", der, line };
  try {
    switch (label) {
      case "CERTIFICATE": case "X509 CERTIFICATE": case "TRUSTED CERTIFICATE":
        b.kind = "certificate"; b.cert = parseCertificate(label === "TRUSTED CERTIFICATE" ? der.slice(0, parseDer(der).end) : der); b.key = b.cert.key; break;
      case "CERTIFICATE REQUEST": case "NEW CERTIFICATE REQUEST":
        b.kind = "csr"; b.csr = parseCsr(der); b.key = b.csr.key; break;
      case "PUBLIC KEY":
        b.kind = "public-key"; b.format = "X.509 SubjectPublicKeyInfo"; b.key = parseSpki(der, parseWhole(der)); break;
      case "RSA PUBLIC KEY": {
        b.kind = "public-key"; b.format = "PKCS#1";
        const top = parseWhole(der);
        const [n, e] = kids(top).map((c) => bytesToBigInt(value(der, c)));
        if (n == null || e == null) throw new Error("Not an RSA public key.");
        b.key = rsaInfo(n, e, publicKeyDer({ n, e }));
        break;
      }
      case "PRIVATE KEY":
        b.kind = "private-key"; b.key = parsePkcs8(der); b.format = "PKCS#8"; break;
      case "RSA PRIVATE KEY":
        b.kind = "private-key"; b.format = "PKCS#1";
        if (legacyEncrypted) { b.kind = "encrypted-key"; b.encrypted = { scheme: "OpenSSL legacy PEM encryption", details: [] }; break; }
        b.key = pkcs1Private(der, parseWhole(der), "PKCS#1"); break;
      case "EC PRIVATE KEY":
        b.kind = "private-key"; b.format = "SEC1";
        if (legacyEncrypted) { b.kind = "encrypted-key"; b.encrypted = { scheme: "OpenSSL legacy PEM encryption", details: [] }; break; }
        b.key = sec1Private(der, parseWhole(der), "SEC1"); break;
      case "ENCRYPTED PRIVATE KEY":
        b.kind = "encrypted-key"; b.format = "PKCS#8, encrypted"; b.encrypted = parseEncryptedPkcs8(der); break;
      case "X509 CRL":
        b.kind = "crl"; b.crl = parseCrl(der); break;
      case "DER":
        return guess(der, line);
      default:
        parseWhole(der);
    }
  } catch (e) {
    b.error = (e as Error).message;
  }
  return b;
}

function parseCrl(der: Uint8Array): NonNullable<Block["crl"]> {
  const top = parseWhole(der);
  const [tbs, sigAlg] = kids(top);
  const t = kids(tbs);
  const i = t[0]?.tag === 0x02 ? 1 : 0;
  const [, issuer, thisU, next] = t.slice(i);
  const hasNext = next && (next.tag === 0x17 || next.tag === 0x18);
  const list = t.slice(i + (hasNext ? 4 : 3)).find((n) => n.tag === 0x30);
  return {
    issuer: parseName(der, issuer),
    thisUpdate: parseTime(der, thisU),
    nextUpdate: hasNext ? parseTime(der, next) : null,
    revoked: kids(list).length,
    sigAlg: oidName(oidOf(der, kids(sigAlg)[0])),
  };
}

/** Bare DER: try each structure in turn. */
function guess(der: Uint8Array, line: number): Block {
  const tries: [string, (d: Uint8Array) => Block][] = [
    ["CERTIFICATE", (d) => { const c = parseCertificate(d); return { label: "CERTIFICATE", kind: "certificate", der: d, cert: c, key: c.key, line }; }],
    ["CERTIFICATE REQUEST", (d) => { const c = parseCsr(d); return { label: "CERTIFICATE REQUEST", kind: "csr", der: d, csr: c, key: c.key, line }; }],
    ["PUBLIC KEY", (d) => ({ label: "PUBLIC KEY", kind: "public-key", format: "X.509 SubjectPublicKeyInfo", der: d, key: parseSpki(d, parseWhole(d)), line })],
    ["PRIVATE KEY", (d) => ({ label: "PRIVATE KEY", kind: "private-key", format: "PKCS#8", der: d, key: parsePkcs8(d), line })],
    ["RSA PRIVATE KEY", (d) => ({ label: "RSA PRIVATE KEY", kind: "private-key", format: "PKCS#1", der: d, key: pkcs1Private(d, parseWhole(d), "PKCS#1"), line })],
    ["EC PRIVATE KEY", (d) => ({ label: "EC PRIVATE KEY", kind: "private-key", format: "SEC1", der: d, key: sec1Private(d, parseWhole(d), "SEC1"), line })],
    ["RSA PUBLIC KEY", (d) => {
      const top = parseWhole(d);
      const c = kids(top);
      if (c.length !== 2 || c[0].tag !== 0x02 || c[1].tag !== 0x02) throw new Error("no");
      const [n, e] = c.map((x) => bytesToBigInt(value(d, x)));
      return { label: "RSA PUBLIC KEY", kind: "public-key", format: "PKCS#1", der: d, key: rsaInfo(n, e, publicKeyDer({ n, e })), line };
    }],
  ];
  for (const [, fn] of tries) {
    try { return fn(der); } catch { /* next */ }
  }
  const b: Block = { label: "DER", kind: "unknown", der, line };
  try { parseWhole(der); } catch (e) { b.error = (e as Error).message; }
  return b;
}

export interface Inspection { blocks: Block[]; error: string | null }

/** Reads every PEM block in the text, or the whole text as Base64 / hex DER when there is no PEM. */
export function inspect(text: string): Inspection {
  const src = text.replace(/\\n/g, "\n").replace(/\r/g, "");
  if (!src.trim()) return { blocks: [], error: null };
  const re = /-----BEGIN ([A-Z0-9 ]+)-----([\s\S]*?)-----END ([A-Z0-9 ]+)-----/g;
  const blocks: Block[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    const line = src.slice(0, m.index).split("\n").length;
    if (m[1] !== m[3]) { blocks.push({ label: m[1], kind: "unknown", der: new Uint8Array(), line, error: `Line ${line}: BEGIN ${m[1]} does not match END ${m[3]}.` }); continue; }
    const headers = /^[A-Za-z-]+:.*$/gm;
    const legacyEncrypted = /Proc-Type:\s*4,\s*ENCRYPTED/i.test(m[2]);
    const body = m[2].replace(headers, "").replace(/["',;]/g, "");
    let der: Uint8Array;
    try { der = b64ToBytes(body); }
    catch { blocks.push({ label: m[1], kind: "unknown", der: new Uint8Array(), line, error: `Line ${line}: the ${m[1]} block is not valid Base64.` }); continue; }
    if (!der.length) { blocks.push({ label: m[1], kind: "unknown", der, line, error: `Line ${line}: the ${m[1]} block is empty.` }); continue; }
    blocks.push(readBlock(m[1], der, line, legacyEncrypted));
  }
  if (blocks.length) return { blocks, error: null };
  if (/-----BEGIN /.test(src)) {
    if (/-----BEGIN OPENSSH PRIVATE KEY-----/.test(src)) return { blocks: [], error: "This is an OpenSSH private key, which is not DER. Convert it with ssh-keygen -p -m PEM -f key first." };
    return { blocks: [], error: "Found a BEGIN line but no matching END line. Is the block cut off?" };
  }
  const compact = src.replace(/["'\s]/g, "");
  let der: Uint8Array;
  if (/^(0x)?[0-9a-fA-F:]+$/.test(compact) && /^(0x)?30/i.test(compact)) {
    try { der = hexToBytes(compact); } catch { return { blocks: [], error: "Not valid hex." }; }
  } else {
    try { der = b64ToBytes(compact); } catch { return { blocks: [], error: "Paste PEM blocks (-----BEGIN …-----) or a Base64 DER value. This text is neither." }; }
  }
  if (der[0] !== 0x30) return { blocks: [], error: "The Base64 decodes, but not to DER data (it should start with a SEQUENCE)." };
  return { blocks: [readBlock("DER", der, 1)], error: null };
}

/** Public key of a block as PEM and one-line Base64 (what X509EncodedKeySpec and RSA encrypt take). */
export function publicKeyOf(b: Block): { pem: string; b64: string; rsa: boolean } | null {
  const spki = b.key?.spki;
  if (!spki) return null;
  return { pem: toPem(spki, "PUBLIC KEY"), b64: bytesToB64(spki), rsa: b.key!.type === "RSA" };
}

/* ---------- raw ASN.1 tree ---------- */

export interface TreeNode {
  name: string;
  /** header + value length, e.g. offset 4, length 256 */
  offset: number;
  length: number;
  preview: string;
  children: TreeNode[];
  /** true when the children were found inside an OCTET STRING / BIT STRING */
  encapsulated?: boolean;
}

const UNIVERSAL: Record<number, string> = {
  1: "BOOLEAN", 2: "INTEGER", 3: "BIT STRING", 4: "OCTET STRING", 5: "NULL", 6: "OBJECT IDENTIFIER", 10: "ENUMERATED",
  12: "UTF8String", 16: "SEQUENCE", 17: "SET", 18: "NumericString", 19: "PrintableString", 20: "T61String", 22: "IA5String",
  23: "UTCTime", 24: "GeneralizedTime", 26: "VisibleString", 27: "GeneralString", 28: "UniversalString", 30: "BMPString",
};

export function tagName(n: Asn1): string {
  if (n.cls === "universal") return UNIVERSAL[n.num] ?? `UNIVERSAL ${n.num}`;
  if (n.cls === "context") return `[${n.num}]`;
  return `[${n.cls.toUpperCase()} ${n.num}]`;
}

const hexPreview = (b: Uint8Array, max = 24) => colonHex(b.subarray(0, max), " ") + (b.length > max ? ` … (${b.length} bytes)` : "");
const printable = (b: Uint8Array) => b.length > 0 && b.every((x) => x >= 0x20 && x < 0x7f);
const ascii = (b: Uint8Array, max = 200) => Array.from(b.subarray(0, max), (x) => String.fromCharCode(x)).join("") + (b.length > max ? "…" : "");

function tryEncapsulated(v: Uint8Array, allowed: number[]): Asn1 | null {
  if (v.length < 2 || !allowed.includes(v[0])) return null;
  try { const n = parseDer(v); return n.end === v.length ? n : null; } catch { return null; }
}

/** Builds a display tree. Stops after `limit` nodes so huge inputs stay fast. */
export function asn1Tree(der: Uint8Array, limit = 3000): TreeNode {
  let count = 0;
  const walk = (buf: Uint8Array, n: Asn1, base: number): TreeNode => {
    count++;
    const v = value(buf, n);
    const node: TreeNode = { name: tagName(n), offset: base + n.offset, length: n.end - n.start, preview: "", children: [] };
    if (n.constructed) {
      if (count < limit) node.children = kids(n).map((c) => walk(buf, c, base));
      else node.preview = `${kids(n).length} items (not shown)`;
      return node;
    }
    if (n.cls === "universal") {
      switch (n.num) {
        case 1: node.preview = v[0] ? "true" : "false"; break;
        case 2: case 10:
          node.preview = v.length <= 6 ? bytesToBigInt(v).toString() + (v.length > 1 ? ` (0x${bytesToHex(stripSign(v))})` : "") : `${bitLen(v)} bits: ${hexPreview(stripSign(v))}`;
          break;
        case 5: node.preview = ""; break;
        case 6: { const o = decodeOid(v); node.preview = OID_NAMES[o] ? `${o} ${OID_NAMES[o]}` : o; break; }
        case 23: case 24: { const d = parseTime(buf, n); node.preview = ascii(v) + (isNaN(d.getTime()) ? "" : ` (${d.toISOString().replace(".000", "")})`); break; }
        case 3: case 4: {
          const inner = n.num === 3 ? v.subarray(1) : v;
          const enc = count < limit && (n.num === 4 || v[0] === 0) ? tryEncapsulated(inner, n.num === 3 ? [0x30] : [0x30, 0x31, 0x02, 0x03, 0x04, 0x06]) : null;
          if (enc) {
            node.encapsulated = true;
            node.preview = n.num === 3 ? `${inner.length * 8} bits, contains DER` : `${inner.length} bytes, contains DER`;
            node.children = [walk(inner, enc, base + n.start + (n.num === 3 ? 1 : 0))];
          } else {
            node.preview = (n.num === 3 ? `${inner.length * 8 - (v[0] ?? 0)} bits: ` : `${v.length} bytes: `) + hexPreview(inner);
          }
          break;
        }
        default:
          node.preview = UNIVERSAL[n.num] ? JSON.stringify(decodeString(buf, n).slice(0, 200)) : hexPreview(v);
      }
    } else {
      node.preview = printable(v) ? JSON.stringify(ascii(v)) : hexPreview(v);
    }
    return node;
  };
  return walk(der, parseDer(der), 0);
}

/* ---------- detect helpers ---------- */

/** Fast check for the home page: first certificate in the text, or null. */
export function firstCertificate(text: string): Certificate | null {
  const m = /-----BEGIN CERTIFICATE-----([\s\S]*?)-----END CERTIFICATE-----/.exec(text);
  if (!m) return null;
  try { return parseCertificate(b64ToBytes(m[1])); } catch { return null; }
}
