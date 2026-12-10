/** Byte / text helpers shared by tools. Pure functions, safe in Node tests. */

export const utf8Encode = (s: string): Uint8Array => new TextEncoder().encode(s);
export const utf8Decode = (b: Uint8Array, fatal = false): string => new TextDecoder("utf-8", { fatal }).decode(b);

export function bytesToB64(bytes: Uint8Array, urlSafe = false): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  let s = btoa(bin);
  if (urlSafe) s = s.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return s;
}

/** Accepts standard or URL-safe Base64, with or without padding, whitespace or a data: prefix. */
export function b64ToBytes(input: string): Uint8Array {
  let s = String(input).replace(/^data:[^,]*,/, "").replace(/\s/g, "").replace(/-/g, "+").replace(/_/g, "/");
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(s)) throw new Error("Not valid Base64.");
  if (s.length % 4 === 1) throw new Error("Not valid Base64: wrong length.");
  while (s.length % 4) s += "=";
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export const bytesToHex = (b: Uint8Array, sep = ""): string => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join(sep);

export function hexToBytes(h: string): Uint8Array {
  const s = String(h).replace(/0x/gi, "").replace(/[\s:,-]/g, "");
  if (s.length % 2 || /[^0-9a-f]/i.test(s)) throw new Error("Not valid hex.");
  const out = new Uint8Array(s.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.substr(i * 2, 2), 16);
  return out;
}

export function formatBytes(n: number): string {
  if (n < 1024) return n + " B";
  if (n < 1048576) return (n / 1024).toFixed(1) + " KB";
  return (n / 1048576).toFixed(2) + " MB";
}

export const plural = (n: number, w: string): string => n.toLocaleString("en-US") + " " + w + (n === 1 ? "" : "s");

export function looksLikeBase64(t: string, minLen = 8): boolean {
  const s = t.trim();
  return s.length >= minLen && /^[A-Za-z0-9+/_-]+={0,2}$/.test(s.replace(/\s/g, ""));
}
