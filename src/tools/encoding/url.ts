/** URL encoding, decoding and parsing. Pure functions, safe in Node tests. */

export type UrlMode = "component" | "full" | "form";

const hex2 = (c: string) => "%" + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0");

/**
 * component: encodeURIComponent (strict: also !'()*, as RFC 3986 asks).
 * full: encodeURI, keeps the URL structure (: / ? & = #).
 * form: application/x-www-form-urlencoded, spaces as +. Same as Java URLEncoder.encode(s, UTF_8).
 * Throws on lone surrogates (cannot be encoded as UTF-8).
 */
export function urlEncode(s: string, mode: UrlMode, strict = false): string {
  try {
    if (mode === "full") return encodeURI(s);
    if (mode === "form") return encodeURIComponent(s).replace(/[!'()~]/g, hex2).replace(/%20/g, "+");
    const out = encodeURIComponent(s);
    return strict ? out.replace(/[!'()*]/g, hex2) : out;
  } catch {
    const i = findLoneSurrogate(s);
    throw new Error(`Position ${i + 1}: the text has a broken character (a lone UTF-16 surrogate) that cannot be encoded.`);
  }
}

function findLoneSurrogate(s: string): number {
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) {
      const n = s.charCodeAt(i + 1);
      if (n >= 0xdc00 && n <= 0xdfff) { i++; continue; }
      return i;
    }
    if (c >= 0xdc00 && c <= 0xdfff) return i;
  }
  return 0;
}

const HEX = /^[0-9a-fA-F]{2}$/;

/**
 * Checks every % escape and reports the first problem with its position (1-based), or null.
 * Problems: % not followed by two hex digits, or escapes whose bytes are not valid UTF-8.
 */
export function findPercentError(s: string): string | null {
  const dec = new TextDecoder("utf-8", { fatal: true });
  let i = 0;
  while (i < s.length) {
    if (s[i] !== "%") { i++; continue; }
    const start = i;
    const bytes: number[] = [];
    while (i < s.length && s[i] === "%") {
      const h = s.slice(i + 1, i + 3);
      if (!HEX.test(h)) {
        const shown = s.slice(i, i + 3);
        return `Position ${i + 1}: "${shown}" is not a valid escape. A % must be followed by two hex digits (write a literal % as %25).`;
      }
      bytes.push(parseInt(h, 16));
      i += 3;
    }
    try { dec.decode(new Uint8Array(bytes)); } catch {
      return `Position ${start + 1}: "${s.slice(start, i)}" is not valid UTF-8. The text may use another charset or be cut in the middle of a character.`;
    }
  }
  return null;
}

/** Decodes with the given mode. Throws an Error with a position on malformed input. */
export function urlDecode(s: string, mode: UrlMode): string {
  const src = mode === "form" ? s.replace(/\+/g, " ") : s;
  const err = findPercentError(src);
  if (err) throw new Error(err);
  return mode === "full" ? decodeURI(src) : decodeURIComponent(src);
}

/** True when the text still contains %XX escapes (probably encoded more than once). */
export const hasEscapes = (s: string): boolean => /%[0-9a-fA-F]{2}/.test(s);

/** Decodes until nothing changes or an error happens (max 10 rounds). Returns the rounds applied. */
export function decodeFully(s: string, mode: UrlMode): { text: string; rounds: number } {
  let text = s;
  let rounds = 0;
  while (rounds < 10 && hasEscapes(text)) {
    let next: string;
    try { next = urlDecode(text, mode); } catch { break; }
    if (next === text) break;
    text = next;
    rounds++;
  }
  return { text, rounds };
}

export interface Param {
  name: string;
  value: string;
  /** How many times this name appears in total. */
  count: number;
  /** 1-based index among the params with the same name. */
  nth: number;
}

/** Parses a query string (with or without the leading ? or #) like URLSearchParams, plus repeat counts. */
export function parseQuery(q: string): Param[] {
  const s = q.replace(/^[?#]/, "");
  if (!s) return [];
  const list = [...new URLSearchParams(s)];
  const totals = new Map<string, number>();
  for (const [k] of list) totals.set(k, (totals.get(k) || 0) + 1);
  const seen = new Map<string, number>();
  return list.map(([name, value]) => {
    const nth = (seen.get(name) || 0) + 1;
    seen.set(name, nth);
    return { name, value, count: totals.get(name)!, nth };
  });
}

/** Params as a JSON-friendly object: repeated names become arrays. */
export function paramsToObject(params: Param[]): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {};
  for (const p of params) {
    const cur = out[p.name];
    if (cur === undefined) out[p.name] = p.count > 1 ? [p.value] : p.value;
    else (cur as string[]).push(p.value);
  }
  return out;
}

export interface ParsedUrl {
  href: string;
  protocol: string;
  username: string;
  password: string;
  hostname: string;
  /** Explicit port, or "" when the default is used. */
  port: string;
  defaultPort: string;
  pathname: string;
  search: string;
  hash: string;
  origin: string;
  params: Param[];
  /** Hash parsed as a query when it looks like one (OAuth implicit flow: #access_token=…&state=…). */
  hashParams: Param[];
}

const DEFAULT_PORTS: Record<string, string> = { "http:": "80", "https:": "443", "ws:": "80", "wss:": "443", "ftp:": "21" };

/** Looks like an absolute URL with a scheme and // (http, https, ftp, ws, custom app schemes…). */
export const looksLikeUrl = (s: string): boolean => /^[a-z][a-z0-9+.-]*:\/\/[^\s]+$/i.test(s.trim());

/** Parses an absolute URL or returns null. */
export function parseUrl(s: string): ParsedUrl | null {
  const t = s.trim();
  if (!looksLikeUrl(t)) return null;
  let u: URL;
  try { u = new URL(t); } catch { return null; }
  const hash = u.hash;
  return {
    href: u.href,
    protocol: u.protocol,
    username: u.username,
    password: u.password,
    hostname: u.hostname,
    port: u.port,
    defaultPort: DEFAULT_PORTS[u.protocol] || "",
    pathname: u.pathname,
    search: u.search,
    hash,
    origin: u.origin === "null" ? "" : u.origin,
    params: parseQuery(u.search),
    hashParams: /^#[^=&]+=/.test(hash) ? parseQuery(hash) : [],
  };
}

/** Safe decode for display: returns the input when it is malformed. */
export function tryDecode(s: string): string {
  try { return decodeURIComponent(s); } catch { return s; }
}
