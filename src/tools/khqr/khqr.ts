/**
 * KHQR (Bakong, National Bank of Cambodia) on top of EMVCo Merchant-Presented QR.
 * Pure logic: TLV parse/encode, CRC-16/CCITT-FALSE, validation, summary and builder.
 * No DOM here so it can be unit-tested in Node.
 */
import { utf8Decode, utf8Encode } from "../../lib/bytes";

/* ---------- CRC ---------- */

/** CRC-16/CCITT-FALSE: poly 0x1021, init 0xFFFF, no reflection, no final XOR. */
export function crc16Bytes(bytes: Uint8Array): number {
  let crc = 0xffff;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i] << 8;
    for (let b = 0; b < 8; b++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc;
}

/** CRC over the UTF-8 bytes of a string (the EMVCo rule; identical to per-character for ASCII). */
export const crc16 = (s: string): number => crc16Bytes(utf8Encode(s));

/** CRC over the low byte of each UTF-16 code unit, as `charCodeAt` based implementations do. */
export function crc16CharCodes(s: string): number {
  const b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 0xff;
  return crc16Bytes(b);
}

export const crcHex = (n: number) => n.toString(16).toUpperCase().padStart(4, "0");

export interface CrcCheck {
  /** false when the string does not end with a 63 field of length 04 */
  present: boolean;
  ok: boolean;
  found: string;
  expected: string;
  /** true when the CRC only matches the per-character variant (non-ASCII text) */
  charCodeVariant: boolean;
}

const CRC_TAIL = /6304([0-9A-Fa-f]{4})$/;

export function checkCrc(s: string): CrcCheck {
  const m = CRC_TAIL.exec(s);
  if (!m) {
    const body = s.endsWith("6304") ? s : s + "6304";
    return { present: false, ok: false, found: "", expected: crcHex(crc16(body)), charCodeVariant: false };
  }
  const body = s.slice(0, -4);
  const expected = crcHex(crc16(body));
  const found = m[1].toUpperCase();
  if (found === expected) return { present: true, ok: true, found, expected, charCodeVariant: false };
  // eslint-disable-next-line no-control-regex
  if (/[^\x00-\x7f]/.test(body) && crcHex(crc16CharCodes(body)) === found) return { present: true, ok: true, found, expected, charCodeVariant: true };
  return { present: true, ok: false, found, expected, charCodeVariant: false };
}

/** Recompute (or add) the trailing 63 CRC field. */
export function fixCrc(s: string): string {
  let body = s.trim();
  if (CRC_TAIL.test(body)) body = body.slice(0, -8);
  else if (body.endsWith("6304")) body = body.slice(0, -4);
  body += "6304";
  return body + crcHex(crc16(body));
}

/* ---------- field names ---------- */

export type Known = "khqr" | "emv" | "unknown";
interface Def { name: string; known: Known }

const TOP: Record<string, Def> = {
  "00": { name: "Payload format indicator", known: "khqr" },
  "01": { name: "Point of initiation method", known: "khqr" },
  "29": { name: "Individual account (Bakong)", known: "khqr" },
  "30": { name: "Merchant account (Bakong)", known: "khqr" },
  "52": { name: "Merchant category code", known: "khqr" },
  "53": { name: "Transaction currency", known: "khqr" },
  "54": { name: "Transaction amount", known: "khqr" },
  "55": { name: "Tip or convenience indicator", known: "emv" },
  "56": { name: "Convenience fee, fixed", known: "emv" },
  "57": { name: "Convenience fee, percentage", known: "emv" },
  "58": { name: "Country code", known: "khqr" },
  "59": { name: "Merchant name", known: "khqr" },
  "60": { name: "Merchant city", known: "khqr" },
  "61": { name: "Postal code", known: "emv" },
  "62": { name: "Additional data", known: "khqr" },
  "63": { name: "CRC", known: "khqr" },
  "64": { name: "Merchant info, alternate language", known: "khqr" },
  "99": { name: "Timestamp", known: "khqr" },
};
const NETWORKS: Record<number, string> = { 2: "Visa", 3: "Visa", 4: "Mastercard", 5: "Mastercard", 9: "Discover", 10: "Discover", 11: "Amex", 12: "Amex", 13: "JCB", 14: "JCB", 15: "UnionPay", 16: "UnionPay" };

const SUB: Record<string, Record<string, string>> = {
  "29": { "00": "Bakong account ID", "01": "Account information", "02": "Acquiring bank" },
  "30": { "00": "Bakong account ID", "01": "Merchant ID", "02": "Acquiring bank" },
  "62": { "01": "Bill number", "02": "Mobile number", "03": "Store label", "04": "Loyalty number", "05": "Reference label", "06": "Customer label", "07": "Terminal label", "08": "Purpose of transaction", "09": "Additional consumer data request", "10": "Merchant tax ID", "11": "Merchant channel" },
  "64": { "00": "Language preference", "01": "Merchant name, alternate language", "02": "Merchant city, alternate language" },
  "99": { "00": "Creation timestamp", "01": "Expiration timestamp" },
};
const KHQR_SUB: Record<string, string[]> = { "29": ["00", "01", "02"], "30": ["00", "01", "02"], "62": ["01", "02", "03", "07", "08"], "64": ["00", "01", "02"], "99": ["00", "01"] };

export function fieldDef(id: string, parent?: string): Def {
  if (parent) {
    const n = SUB[parent]?.[id];
    if (n) return { name: n, known: KHQR_SUB[parent]?.includes(id) ? "khqr" : "emv" };
    const p = Number(parent);
    if (p >= 26 && p <= 51 && id === "00") return { name: "Globally unique identifier", known: "emv" };
    return { name: "Unknown", known: "unknown" };
  }
  if (TOP[id]) return TOP[id];
  const n = Number(id);
  if (n >= 2 && n <= 25) return { name: `Card network account${NETWORKS[n] ? ` (${NETWORKS[n]})` : ""}`, known: "emv" };
  if (n >= 26 && n <= 51) return { name: "Merchant account information", known: "emv" };
  return { name: "Unknown", known: "unknown" };
}

/** Top-level tags whose value is itself TLV. */
const isTemplate = (id: string) => { const n = Number(id); return (n >= 26 && n <= 51) || n === 62 || n === 64 || (n >= 80 && n <= 99); };

/* ---------- TLV parse ---------- */

export type Unit = "chars" | "bytes";

export interface Field {
  id: string;
  length: number;
  value: string;
  /** offset of the ID in the whole string, in `unit`s */
  pos: number;
  name: string;
  known: Known;
  children?: Field[];
  /** set when a template value is not valid TLV */
  nestedError?: string;
}

export interface Parsed {
  fields: Field[];
  error: string | null;
  errorPos: number | null;
  unit: Unit;
}

interface Src { length: number; slice(a: number, b: number): string }
function source(s: string, unit: Unit): Src {
  if (unit === "chars") return { length: s.length, slice: (a, b) => s.slice(a, b) };
  const bytes = utf8Encode(s);
  return { length: bytes.length, slice: (a, b) => utf8Decode(bytes.subarray(a, b)) };
}

const unitWord = (n: number, unit: Unit) => `${n} ${unit === "chars" ? "character" : "byte"}${n === 1 ? "" : "s"}`;

function parseLevel(s: string, unit: Unit, base: number, parent?: string): { fields: Field[]; error: string | null; errorPos: number | null } {
  const src = source(s, unit);
  const fields: Field[] = [];
  let p = 0;
  while (p < src.length) {
    const at = base + p;
    const where = parent ? `inside field ${parent}` : "";
    if (src.length - p < 4) {
      return { fields, error: `Position ${at}${where ? " " + where : ""}: "${src.slice(p, src.length)}" is too short to be a field (a field needs a 2-digit ID and a 2-digit length).`, errorPos: at };
    }
    const id = src.slice(p, p + 2);
    if (!/^\d\d$/.test(id)) return { fields, error: `Position ${at}${where ? " " + where : ""}: expected a 2-digit field ID, found "${id}".`, errorPos: at };
    const lenStr = src.slice(p + 2, p + 4);
    if (!/^\d\d$/.test(lenStr)) return { fields, error: `Field ${parent ? parent + "." : ""}${id} at position ${at}: length "${lenStr}" is not a 2-digit number.`, errorPos: at + 2 };
    const length = Number(lenStr);
    const remain = src.length - p - 4;
    if (length > remain) {
      return { fields, error: `Field ${parent ? parent + "." : ""}${id} at position ${at} says length ${length} but only ${unitWord(remain, unit)} remain.`, errorPos: at };
    }
    const value = src.slice(p + 4, p + 4 + length);
    const def = fieldDef(id, parent);
    const f: Field = { id, length, value, pos: at, name: def.name, known: def.known };
    if (!parent && isTemplate(id) && length > 0) {
      const sub = parseLevel(value, unit, at + 4, id);
      if (sub.error) { if (def.known !== "unknown") f.nestedError = sub.error; }
      else f.children = sub.fields;
    }
    fields.push(f);
    p += 4 + length;
  }
  return { fields, error: null, errorPos: null };
}

/**
 * Parse a KHQR / EMV string. Lengths count characters (as the KHQR SDK does); if that fails and the
 * text has non-ASCII characters, UTF-8 byte lengths are tried too.
 */
export function parseKhqr(input: string): Parsed {
  const s = input;
  const r = parseLevel(s, "chars", 0);
  // eslint-disable-next-line no-control-regex
  if (r.error && /[^\x00-\x7f]/.test(s)) {
    const b = parseLevel(s, "bytes", 0);
    if (!b.error) return { ...b, unit: "bytes" };
  }
  return { ...r, unit: "chars" };
}

/** Trim whitespace and surrounding quotes from pasted text. */
export function cleanInput(t: string): string {
  let s = t.trim();
  if (s.length > 1 && /^(["'`]).*\1$/s.test(s)) s = s.slice(1, -1).trim();
  return s;
}

/* ---------- reading values ---------- */

export const CURRENCIES: Record<string, { code: "KHR" | "USD"; decimals: number; symbol: string }> = {
  "116": { code: "KHR", decimals: 0, symbol: "៛" },
  "840": { code: "USD", decimals: 2, symbol: "$" },
};
export const CURRENCY_NUM = { KHR: "116", USD: "840" } as const;

const MCC: Record<string, string> = {
  "5999": "Miscellaneous and specialty retail",
  "5812": "Restaurants",
  "5814": "Fast food",
  "5411": "Grocery stores, supermarkets",
  "4121": "Taxis and ride sharing",
  "5541": "Service stations",
  "5311": "Department stores",
  "5912": "Drug stores, pharmacies",
  "7011": "Hotels",
  "4900": "Utilities",
  "6012": "Financial institutions",
  "8299": "Schools and educational services",
};

const get = (fields: Field[] | undefined, id: string) => fields?.find((f) => f.id === id);

/** A short human reading of a field's value, shown next to it in the table. */
export function meaning(f: Field, parent?: string): string | null {
  if (parent === "99" && /^\d{13}$/.test(f.value)) return isoMinute(Number(f.value));
  if (parent) return null;
  switch (f.id) {
    case "00": return f.value === "01" ? "Version 01" : null;
    case "01": return f.value === "11" ? "Static (payer enters amount)" : f.value === "12" ? "Dynamic (amount included)" : null;
    case "52": return MCC[f.value] ?? null;
    case "53": return CURRENCIES[f.value]?.code ?? null;
    case "58": return f.value === "KH" ? "Cambodia" : null;
    default: return null;
  }
}

/** "2030-01-01 07:00 UTC" style, used in tables and notes. */
export function isoMinute(ms: number): string {
  const d = new Date(ms);
  if (isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 16).replace("T", " ") + " UTC";
}

export interface Summary {
  accountType: "individual" | "merchant" | null;
  accountId: string;
  accountInfo: string;
  merchantId: string;
  bank: string;
  merchantName: string;
  merchantCity: string;
  amount: string;
  currencyNum: string;
  currency: string;
  dynamic: boolean | null;
  mcc: string;
  country: string;
  billNumber: string;
  mobileNumber: string;
  storeLabel: string;
  terminalLabel: string;
  purpose: string;
  altLanguage: string;
  altName: string;
  altCity: string;
  createdMs: number | null;
  expiresMs: number | null;
}

export function summarize(fields: Field[]): Summary {
  const v = (id: string) => get(fields, id)?.value ?? "";
  const acc = get(fields, "29") ?? get(fields, "30");
  const sub = (f: Field | undefined, id: string) => get(f?.children, id)?.value ?? "";
  const add = get(fields, "62");
  const lang = get(fields, "64");
  const ts = get(fields, "99");
  const num = (x: string) => (/^\d{10,13}$/.test(x) ? (x.length === 13 ? Number(x) : Number(x) * 1000) : null);
  const poi = v("01");
  return {
    accountType: acc ? (acc.id === "29" ? "individual" : "merchant") : null,
    accountId: sub(acc, "00"),
    accountInfo: acc?.id === "29" ? sub(acc, "01") : "",
    merchantId: acc?.id === "30" ? sub(acc, "01") : "",
    bank: sub(acc, "02"),
    merchantName: v("59"),
    merchantCity: v("60"),
    amount: v("54"),
    currencyNum: v("53"),
    currency: CURRENCIES[v("53")]?.code ?? v("53"),
    dynamic: poi === "12" ? true : poi === "11" ? false : null,
    mcc: v("52"),
    country: v("58"),
    billNumber: sub(add, "01"),
    mobileNumber: sub(add, "02"),
    storeLabel: sub(add, "03"),
    terminalLabel: sub(add, "07"),
    purpose: sub(add, "08"),
    altLanguage: sub(lang, "00"),
    altName: sub(lang, "01"),
    altCity: sub(lang, "02"),
    createdMs: num(sub(ts, "00")),
    expiresMs: num(sub(ts, "01")),
  };
}

/** Group digits for display: 15000 -> "15,000", 1.5 -> "1.50" for USD. */
export function formatAmount(amount: string, currency: string): string {
  if (!/^\d+(\.\d+)?$/.test(amount)) return amount;
  const [i, d = ""] = amount.split(".");
  const int = i.replace(/^0+(?=\d)/, "").replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  if (currency === "USD") return `${int}.${(d + "00").slice(0, Math.max(2, d.length))}`;
  return d ? `${int}.${d}` : int;
}

/* ---------- validation ---------- */

export interface Issue { level: "err" | "warn" | "info"; msg: string }

export const LIMITS = { accountId: 32, accountInfo: 32, merchantId: 32, bank: 32, merchantName: 25, merchantCity: 15, amount: 13, billNumber: 25, mobileNumber: 25, storeLabel: 25, terminalLabel: 25, purpose: 25, altName: 25, altCity: 15 } as const;

export const ACCOUNT_ID_RE = /^[^\s@]+@[^\s@]+$/;

export function checkAmount(amount: string, currency: string): string | null {
  if (!/^\d+(\.\d+)?$/.test(amount)) return `Amount "${amount}" is not a plain number (digits with an optional decimal point).`;
  const dec = amount.split(".")[1]?.length ?? 0;
  if (currency === "KHR" && dec > 0) return "KHR amounts have no decimals.";
  if (currency === "USD" && dec > 2) return "USD amounts have at most 2 decimals.";
  if (Number(amount) <= 0) return "Amount must be more than zero.";
  if (amount.length > LIMITS.amount) return `Amount is ${amount.length} characters, the limit is ${LIMITS.amount}.`;
  return null;
}

/** Content checks on a structurally valid string (CRC is checked separately). */
export function validate(fields: Field[], now = Date.now()): Issue[] {
  const out: Issue[] = [];
  const seen = new Set<string>();
  for (const f of fields) {
    if (seen.has(f.id)) out.push({ level: "warn", msg: `Field ${f.id} appears more than once.` });
    seen.add(f.id);
    if (f.nestedError) out.push({ level: "err", msg: f.nestedError });
  }
  const has = (id: string) => seen.has(id);
  const v = (id: string) => get(fields, id)?.value ?? "";
  if (fields[0]?.id !== "00") out.push({ level: "err", msg: "Field 00 (payload format indicator) must come first." });
  else if (v("00") !== "01") out.push({ level: "warn", msg: `Payload format indicator is "${v("00")}", expected "01".` });
  if (has("01") && !["11", "12"].includes(v("01"))) out.push({ level: "warn", msg: `Point of initiation is "${v("01")}", expected 11 (static) or 12 (dynamic).` });
  const acc = get(fields, "29") ?? get(fields, "30");
  if (!acc) out.push({ level: "err", msg: "No Bakong account: field 29 (individual) or 30 (merchant) is missing." });
  else if (acc.children) {
    const id = get(acc.children, "00")?.value ?? "";
    if (!id) out.push({ level: "err", msg: `Field ${acc.id} has no Bakong account ID (sub-field 00).` });
    else if (!ACCOUNT_ID_RE.test(id)) out.push({ level: "warn", msg: `Bakong account ID "${id}" is not in the name@bank form.` });
    else if (id.length > LIMITS.accountId) out.push({ level: "warn", msg: `Bakong account ID is ${id.length} characters, the limit is ${LIMITS.accountId}.` });
    if (acc.id === "30" && !get(acc.children, "01")) out.push({ level: "warn", msg: "Merchant account (30) has no merchant ID (sub-field 01)." });
    if (acc.id === "30" && !get(acc.children, "02")) out.push({ level: "warn", msg: "Merchant account (30) has no acquiring bank (sub-field 02)." });
  }
  if (!has("52")) out.push({ level: "warn", msg: "Merchant category code (52) is missing." });
  else if (!/^\d{4}$/.test(v("52"))) out.push({ level: "warn", msg: `Merchant category code "${v("52")}" should be 4 digits.` });
  const cur = CURRENCIES[v("53")]?.code;
  if (!has("53")) out.push({ level: "err", msg: "Transaction currency (53) is missing." });
  else if (!cur) out.push({ level: "warn", msg: `Currency "${v("53")}" is not KHR (116) or USD (840).` });
  if (has("54")) {
    const e = checkAmount(v("54"), cur ?? "USD");
    if (e) out.push({ level: "warn", msg: e });
    if (v("01") === "11") out.push({ level: "warn", msg: "Static QR (01 = 11) carries an amount; dynamic (12) is expected." });
  } else if (v("01") === "12") out.push({ level: "warn", msg: "Dynamic QR (01 = 12) has no amount (54)." });
  if (!has("58")) out.push({ level: "warn", msg: "Country code (58) is missing." });
  else if (v("58") !== "KH") out.push({ level: "warn", msg: `Country code is "${v("58")}", expected "KH".` });
  if (!has("59")) out.push({ level: "err", msg: "Merchant name (59) is missing." });
  else if (v("59").length > LIMITS.merchantName) out.push({ level: "warn", msg: `Merchant name is ${v("59").length} characters, the limit is ${LIMITS.merchantName}.` });
  if (!has("60")) out.push({ level: "warn", msg: "Merchant city (60) is missing." });
  else if (v("60").length > LIMITS.merchantCity) out.push({ level: "warn", msg: `Merchant city is ${v("60").length} characters, the limit is ${LIMITS.merchantCity}.` });
  const last = fields[fields.length - 1];
  if (has("63") && last?.id !== "63") out.push({ level: "err", msg: "CRC (63) must be the last field." });
  const ts = get(fields, "99");
  if (ts?.children) {
    for (const c of ts.children) if (!/^\d{13}$/.test(c.value)) out.push({ level: "warn", msg: `Timestamp 99.${c.id} "${c.value}" is not 13-digit milliseconds.` });
    const s = summarize(fields);
    if (s.createdMs && s.expiresMs && s.expiresMs <= s.createdMs) out.push({ level: "warn", msg: "Expiration is not after creation." });
    if (s.expiresMs && s.expiresMs < now) out.push({ level: "warn", msg: `This QR expired ${isoMinute(s.expiresMs)}.` });
  } else if (v("01") === "12") out.push({ level: "info", msg: "Dynamic QR without an expiration (99). Newer KHQR readers expect one." });
  return out;
}

/* ---------- build ---------- */

export function tlv(id: string, value: string): string {
  if (value.length > 99) throw new Error(`Field ${id} is ${value.length} characters, a field holds at most 99.`);
  return id + String(value.length).padStart(2, "0") + value;
}

export interface KhqrInput {
  type: "individual" | "merchant";
  accountId: string;
  accountInfo?: string;
  merchantId?: string;
  bank?: string;
  merchantName: string;
  merchantCity: string;
  currency: "KHR" | "USD";
  /** empty = static QR */
  amount?: string;
  mcc?: string;
  billNumber?: string;
  mobileNumber?: string;
  storeLabel?: string;
  terminalLabel?: string;
  purpose?: string;
  altLanguage?: string;
  altName?: string;
  altCity?: string;
  /** only written for dynamic QR */
  createdMs?: number;
  expiresMs?: number;
}

export interface BuildIssue { field: keyof KhqrInput | "string"; level: "err" | "warn"; msg: string }
export interface Built { text: string | null; issues: BuildIssue[] }

/** Remove grouping commas/spaces a user may type: "15,000" -> "15000". */
export const normalizeAmount = (a: string) => a.trim().replace(/[\s,_]/g, "");

export function buildKhqr(inp: KhqrInput): Built {
  const issues: BuildIssue[] = [];
  const err = (field: BuildIssue["field"], msg: string) => issues.push({ field, level: "err", msg });
  const warn = (field: BuildIssue["field"], msg: string) => issues.push({ field, level: "warn", msg });
  const t = (x?: string) => (x ?? "").trim();

  const accountId = t(inp.accountId);
  if (!accountId) err("accountId", "Bakong account ID is required.");
  else if (!ACCOUNT_ID_RE.test(accountId)) err("accountId", "Bakong account ID must look like name@bank, for example john_smith@devb.");
  const name = t(inp.merchantName);
  if (!name) err("merchantName", "Merchant name is required.");
  const city = t(inp.merchantCity);
  if (!city) err("merchantCity", "Merchant city is required.");
  const mcc = t(inp.mcc) || "5999";
  if (!/^\d{4}$/.test(mcc)) err("mcc", "Merchant category code must be 4 digits.");
  const amount = normalizeAmount(inp.amount ?? "");
  if (amount) { const e = checkAmount(amount, inp.currency); if (e) err("amount", e); }
  if (inp.type === "merchant") {
    if (!t(inp.merchantId)) warn("merchantId", "A merchant account normally has a merchant ID.");
    if (!t(inp.bank)) warn("bank", "A merchant account normally names the acquiring bank.");
  }
  const lens: [keyof typeof LIMITS & keyof KhqrInput, string, string][] = [
    ["accountId", "Bakong account ID", accountId], ["accountInfo", "Account information", t(inp.accountInfo)], ["merchantId", "Merchant ID", t(inp.merchantId)],
    ["bank", "Acquiring bank", t(inp.bank)], ["merchantName", "Merchant name", name], ["merchantCity", "Merchant city", city],
    ["billNumber", "Bill number", t(inp.billNumber)], ["mobileNumber", "Mobile number", t(inp.mobileNumber)], ["storeLabel", "Store label", t(inp.storeLabel)],
    ["terminalLabel", "Terminal label", t(inp.terminalLabel)], ["purpose", "Purpose", t(inp.purpose)], ["altName", "Alternate name", t(inp.altName)], ["altCity", "Alternate city", t(inp.altCity)],
  ];
  for (const [k, label, val] of lens) {
    if (val.length > LIMITS[k]) warn(k, `${label} is ${val.length} characters, KHQR allows ${LIMITS[k]}. Some apps reject or cut it.`);
  }
  if ((t(inp.altName) || t(inp.altCity)) && !t(inp.altLanguage)) warn("altLanguage", "Set the language code (for example km) for the alternate name.");
  if (inp.createdMs != null && inp.expiresMs != null && inp.expiresMs <= inp.createdMs) err("expiresMs", "Expiration must be after creation.");
  if (issues.some((i) => i.level === "err")) return { text: null, issues };

  try {
    const dynamic = Boolean(amount);
    const acc = tlv("00", accountId)
      + (inp.type === "individual"
        ? (t(inp.accountInfo) ? tlv("01", t(inp.accountInfo)) : "") + (t(inp.bank) ? tlv("02", t(inp.bank)) : "")
        : (t(inp.merchantId) ? tlv("01", t(inp.merchantId)) : "") + (t(inp.bank) ? tlv("02", t(inp.bank)) : ""));
    const add = [["01", inp.billNumber], ["02", inp.mobileNumber], ["03", inp.storeLabel], ["07", inp.terminalLabel], ["08", inp.purpose]]
      .filter(([, x]) => t(x)).map(([id, x]) => tlv(id!, t(x))).join("");
    const lang = t(inp.altName) || t(inp.altCity)
      ? tlv("00", t(inp.altLanguage) || "km") + (t(inp.altName) ? tlv("01", t(inp.altName)) : "") + (t(inp.altCity) ? tlv("02", t(inp.altCity)) : "")
      : "";
    let ts = "";
    if (dynamic && (inp.createdMs != null || inp.expiresMs != null)) {
      ts = (inp.createdMs != null ? tlv("00", String(Math.round(inp.createdMs))) : "") + (inp.expiresMs != null ? tlv("01", String(Math.round(inp.expiresMs))) : "");
    }
    let s = tlv("00", "01") + tlv("01", dynamic ? "12" : "11")
      + tlv(inp.type === "individual" ? "29" : "30", acc)
      + tlv("52", mcc) + tlv("53", CURRENCY_NUM[inp.currency])
      + (dynamic ? tlv("54", amount) : "")
      + tlv("58", "KH") + tlv("59", name) + tlv("60", city)
      + (add ? tlv("62", add) : "")
      + (lang ? tlv("64", lang) : "")
      + (ts ? tlv("99", ts) : "")
      + "6304";
    s += crcHex(crc16(s));
    return { text: s, issues };
  } catch (e) {
    issues.push({ field: "string", level: "err", msg: (e as Error).message });
    return { text: null, issues };
  }
}

/** Fill a builder form from a decoded KHQR (for "edit in builder"). */
export function inputFromSummary(s: Summary): KhqrInput {
  return {
    type: s.accountType ?? "individual",
    accountId: s.accountId,
    accountInfo: s.accountInfo,
    merchantId: s.merchantId,
    bank: s.bank,
    merchantName: s.merchantName,
    merchantCity: s.merchantCity,
    currency: s.currency === "KHR" ? "KHR" : "USD",
    amount: s.amount,
    mcc: s.mcc || "5999",
    billNumber: s.billNumber,
    mobileNumber: s.mobileNumber,
    storeLabel: s.storeLabel,
    terminalLabel: s.terminalLabel,
    purpose: s.purpose,
    altLanguage: s.altLanguage,
    altName: s.altName,
    altCity: s.altCity,
  };
}

/* ---------- detect + sample ---------- */

export function looksLikeKhqr(text: string): boolean {
  return text.length >= 20 && text.length <= 1000 && text.startsWith("000201");
}

/** A valid dynamic individual KHQR used as the example. */
export const SAMPLE_KHQR = buildKhqr({
  type: "individual",
  accountId: "tabkit_tool@aclb",
  bank: "ACLEDA Bank",
  merchantName: "TabkitTool Test",
  merchantCity: "Phnom Penh",
  currency: "USD",
  amount: "1.50",
  mcc: "5999",
  billNumber: "INV-2026-0042",
  storeLabel: "TabkitTool",
  createdMs: Date.UTC(2026, 11, 1, 2, 0, 0),
  expiresMs: Date.UTC(2030, 0, 1, 0, 0, 0),
}).text!;

/* ---------- time ---------- */

/** "in 3 years", "5 minutes ago", "just now". */
export function relTime(ms: number, now = Date.now()): string {
  const d = ms - now;
  const a = Math.abs(d);
  if (a < 30_000) return "just now";
  const units: [number, string][] = [[365.25 * 864e5, "year"], [30.44 * 864e5, "month"], [864e5, "day"], [36e5, "hour"], [6e4, "minute"], [1e3, "second"]];
  for (const [size, name] of units) {
    if (a >= size || name === "second") {
      const n = Math.floor(a / size);
      const w = `${n} ${name}${n === 1 ? "" : "s"}`;
      return d > 0 ? `in ${w}` : `${w} ago`;
    }
  }
  return "";
}
