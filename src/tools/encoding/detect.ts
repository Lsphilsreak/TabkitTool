/** Home-page detection and samples for the encoding tools. Pure (no React), safe in Node tests. */
import type { Detection } from "../../core/types";
import { formatBytes, plural } from "../../lib/bytes";
import { b64DecodedSize, decodeB64, decodeB64Head, isB64Shape, printableRatio, tryUtf8 } from "./b64";
import { parseHex } from "./hex";
import { imageSize, sniff } from "./sniff";
import { findPercentError, parseUrl } from "./url";

const dims = (d: { width: number; height: number }) => `${Math.round(d.width)} × ${Math.round(d.height)}`;

export const SAMPLE_URL =
  "https://auth.example-bank.com.kh/oauth2/authorize?response_type=code&client_id=mobile-banking&redirect_uri=https%3A%2F%2Fapp.example.com%2Fcallback%3Fsource%3Dkhqr%26lang%3Dkm&scope=openid%20profile%20payments&state=Zm9vYmFy%2B%2F%3D&memo=Coffee%20%26%20cake%20%E1%9E%80%E1%9E%B6%E1%9E%A0%E1%9F%92%E1%9E%9C%E1%9F%81&tag=mobile&tag=khqr#step=consent";

export function detectUrl(text: string): Detection | null {
  const t = text.trim();
  if (t.length < 4) return null;
  if (/^https?:\/\/\S+$/i.test(t)) {
    const u = parseUrl(t);
    if (!u) return null;
    return { score: 0.9, note: `URL with ${plural(u.params.length, "query parameter")}` };
  }
  if (/%[0-9A-Fa-f]{2}/.test(t) && !/^data:/i.test(t)) {
    if (findPercentError(t)) return null;
    const n = (t.match(/%[0-9A-Fa-f]{2}/g) || []).length;
    let preview = "";
    try { preview = decodeURIComponent(t).replace(/\s+/g, " ").slice(0, 40); } catch { /* keep empty */ }
    return { score: 0.7, note: preview ? `Percent-encoded text: “${preview}${t.length > 40 ? "…" : ""}”` : `Percent-encoded text with ${plural(n, "escape")}` };
  }
  return null;
}

export const SAMPLE_PNG =
  "iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAABlUlEQVR42mPwd3vKMJCYYag5wAWIe4H4CBC/BOI/UPwSKtYLVUN1B2QA8XUg/k8kvg7VQ7EDjKA++08mPgI1gywHhEGD9z+F+A/ULJIcEEYFi9FxGLEOMKKSz7GFhBExDjhCA8uR0wReB2RQy7JQXwjGIpeBzwHXqWF5e+Pb/79//wPj5po32LIoVge4UMPyxqo3/5HBjq1fsKlzweaAXkotryp+/f/Xz38oDsASAv+hdmE4gKLEV5zz6v/nT39RLO/reEcwMSI74CUuwxMinuO1PDf15f83r/+gWD61/z0+PS+xOQBr3j9+5BvYQBCNTT4t7sX/Z09+o1g+Z/oHYsoEwg4A+RwZoDsiPvz5//t3f6GoWTTvI7GFEnFRAAsBdEdEBDz7f+PaTxS5lUs/EZtmXpKUCLE54uL5HyhiG9Z8JqtEJDobojsCGWzb/IXUXNNLVkGEzRF7d30lJ9u6kF0UIzviyMFv5Fh+neLKaBUwsa0iPsGRVBkNeHU8KBokA94kGxSN0kHRLB8UHZNB0zUbvr1jAHgntw05QayxAAAAAElFTkSuQmCC";

const IMAGE_PREFIXES: [string, string][] = [["iVBORw0KGgo", "PNG"], ["/9j/", "JPEG"], ["R0lGOD", "GIF"], ["UklGR", "WebP"], ["PHN2Zy", "SVG"], ["Qk", "BMP"], ["AAABAA", "ICO"]];

export function detectImage(text: string): Detection | null {
  const t = text.trim();
  const m = /^data:(image\/[\w.+-]+)[;,]/i.exec(t);
  if (m) return { score: 0.95, note: `Data URI with a ${m[1].toLowerCase()} image` };
  const hit = IMAGE_PREFIXES.find(([p]) => t.startsWith(p));
  if (!hit || t.length < 16 || !/^[A-Za-z0-9+/=_\-\s]+$/.test(t.slice(0, 4096))) return null;
  const head = decodeB64Head(t, 4096);
  if (!head) return null;
  const type = sniff(head);
  if (type.kind !== "image") return null;
  const size = imageSize(head);
  // BMP and ICO prefixes are short, so only claim them when the header checks out.
  if ((hit[1] === "BMP" || hit[1] === "ICO") && !size) return null;
  return { score: 0.9, note: `Base64 ${type.label}${size ? `, ${dims(size)}` : ""}` };
}

export const SAMPLE_PDF =
  "JVBERi0xLjQKMSAwIG9iago8PCAvVHlwZSAvQ2F0YWxvZyAvUGFnZXMgMiAwIFIgPj4KZW5kb2JqCjIgMCBvYmoKPDwgL1R5cGUgL1BhZ2VzIC9LaWRzIFszIDAgUl0gL0NvdW50IDEgPj4KZW5kb2JqCjMgMCBvYmoKPDwgL1R5cGUgL1BhZ2UgL1BhcmVudCAyIDAgUiAvTWVkaWFCb3ggWzAgMCAzMDAgMTQ0XSAvQ29udGVudHMgNCAwIFIgL1Jlc291cmNlcyA8PCAvRm9udCA8PCAvRjEgNSAwIFIgPj4gPj4gPj4KZW5kb2JqCjQgMCBvYmoKPDwgL0xlbmd0aCA4NiA+PgpzdHJlYW0KQlQgL0YxIDE4IFRmIDI0IDkwIFRkIChQYXltZW50IHJlY2VpcHQpIFRqIDAgLTMwIFRkIC9GMSAxMiBUZiAoQW1vdW50OiA0LjUwIFVTRCkgVGogRVQKZW5kc3RyZWFtCmVuZG9iago1IDAgb2JqCjw8IC9UeXBlIC9Gb250IC9TdWJ0eXBlIC9UeXBlMSAvQmFzZUZvbnQgL0hlbHZldGljYSA+PgplbmRvYmoKeHJlZgowIDYKMDAwMDAwMDAwMCA2NTUzNSBmIAowMDAwMDAwMDA5IDAwMDAwIG4gCjAwMDAwMDAwNTggMDAwMDAgbiAKMDAwMDAwMDExNSAwMDAwMCBuIAowMDAwMDAwMjQxIDAwMDAwIG4gCjAwMDAwMDAzNzcgMDAwMDAgbiAKdHJhaWxlcgo8PCAvU2l6ZSA2IC9Sb290IDEgMCBSID4+CnN0YXJ0eHJlZgo0NDcKJSVFT0YK";

export function detectFile(text: string): Detection | null {
  const t = text.trim();
  if (t.length <= 200 || !isB64Shape(t.slice(0, 8192))) return null;
  const head = decodeB64Head(t, 16_384);
  if (!head) return null;
  const type = sniff(head);
  // images belong to Base64 to image; DER keys and certificates to the security tools
  if (type.kind === "image" || type.kind === "text" || type.ext === "bin" || type.ext === "der") return null;
  return { score: 0.85, note: `Base64 of a ${type.label}, about ${formatBytes(b64DecodedSize(t))}` };
}

/** If the text is Base64 of readable UTF-8, returns the decoded text, else null. Cheap for big inputs. */
export function decodePrintable(text: string): string | null {
  const t = text.trim();
  if (t.length < 8 || t.startsWith("-----") || t.includes(".") || /^data:/i.test(t)) return null;
  const big = t.length > 8192;
  const compact = (big ? t.slice(0, 8192) : t).replace(/\s/g, "");
  if (!/^[A-Za-z0-9+/\-_]+={0,2}$/.test(compact)) return null;
  if (big && !/^[A-Za-z0-9+/\-_=\s]+$/.test(t.slice(-200))) return null;
  const body = compact.replace(/=+$/, "");
  // hex strings, numbers and plain lower-case words are not Base64 in practice
  if (/^[0-9a-fA-F]+$/.test(body) || /^[a-z]+$/.test(body)) return null;
  if (/[-_]/.test(body) && /[+/]/.test(body)) return null;
  if (compact.length !== body.length && compact.length % 4) return null;
  let s: string | null;
  if (!big) {
    try { s = tryUtf8(decodeB64(t).bytes); } catch { return null; }
  } else {
    const b = decodeB64Head(t, 8000);
    if (!b) return null;
    s = tryUtf8(b.subarray(0, b.length - 3)) ?? tryUtf8(b.subarray(0, b.length - 2)) ?? tryUtf8(b.subarray(0, b.length - 1)) ?? tryUtf8(b);
  }
  if (!s || s.trim().length < 4) return null;
  return printableRatio(s) >= 0.95 ? s : null;
}

export const SAMPLE_B64_TEXT = "eyJtZXJjaGFudCI6IkNvZmZlZSBDb3JuZXIiLCJhbW91bnQiOjQuNSwiY3VycmVuY3kiOiJVU0QifQ==";

export function detectText(text: string): Detection | null {
  const s = decodePrintable(text);
  if (!s) return null;
  const q = s.replace(/\s+/g, " ").trim();
  return { score: 0.6, note: `Base64 of text: “${q.slice(0, 40)}${q.length > 40 ? "…" : ""}”` };
}

/** Strips separators and 0x so a hex value can be checked. Null when it is not hex. */
export function hexDigits(t: string): string | null {
  const s = t.trim();
  if (/^(0x)?[0-9a-fA-F]+$/.test(s)) return s.replace(/^0x/i, "");
  if (/^[0-9a-fA-F]{2}([ :][0-9a-fA-F]{2})+$/.test(s)) return s.replace(/[ :]/g, "");
  if (/^(0x[0-9a-fA-F]{2}[ ,]*)+$/.test(s)) return s.replace(/0x|[ ,]/gi, "");
  return null;
}

export const SAMPLE_HEX = "50 61 69 64 20 34 2e 35 30 20 55 53 44 20 76 69 61 20 4b 48 51 52";

export function detectHex(text: string): Detection | null {
  const t = text.trim();
  if (t.length < 8 || t.length > 100_000) return null;
  const d = hexDigits(t);
  if (!d || d.length < 8 || d.length % 2) return null;
  // plain numbers are more likely decimal (timestamps, amounts) unless written as hex on purpose
  if (/^\d+$/.test(t)) return null;
  let note = `Hex, ${plural(d.length / 2, "byte")}`;
  try {
    const s = tryUtf8(parseHex(d));
    if (s && printableRatio(s) === 1 && /[a-z]{2}/i.test(s)) note += `: “${s.slice(0, 32)}${s.length > 32 ? "…" : ""}”`;
  } catch { /* keep the plain note */ }
  return { score: 0.55, note };
}
