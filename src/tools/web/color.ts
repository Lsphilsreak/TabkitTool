/**
 * Colour parsing and conversion: HEX, RGB, HSL, OKLCH, Android ARGB, WCAG contrast and shade scales.
 * Pure, safe in Node tests (named colours are resolved by the page with the browser's help).
 */

export interface RGBA { r: number; g: number; b: number; a: number }
export interface HSL { h: number; s: number; l: number }
export interface OKLCH { l: number; c: number; h: number }

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const round = (v: number, d = 0) => { const p = 10 ** d; return Math.round(v * p) / p; };

/* ---------- parse ---------- */

function hexToRgba(h: string): RGBA | null {
  let x = h.replace(/^#|^0x/i, "");
  if (!/^[0-9a-f]+$/i.test(x)) return null;
  if (x.length === 3 || x.length === 4) x = [...x].map((c) => c + c).join("");
  if (x.length !== 6 && x.length !== 8) return null;
  const n = (i: number) => parseInt(x.slice(i, i + 2), 16);
  return { r: n(0), g: n(2), b: n(4), a: x.length === 8 ? round(n(6) / 255, 3) : 1 };
}

/** Number with optional %, scaled so 100% = `full`. */
function num(t: string, full: number): number {
  const v = parseFloat(t);
  if (Number.isNaN(v)) throw new Error(`“${t}” is not a number.`);
  return t.trim().endsWith("%") ? (v / 100) * full : v;
}

function hue(t: string): number {
  const v = parseFloat(t);
  if (Number.isNaN(v)) throw new Error(`“${t}” is not an angle.`);
  if (/turn$/i.test(t)) return v * 360;
  if (/rad$/i.test(t)) return (v * 180) / Math.PI;
  if (/grad$/i.test(t)) return v * 0.9;
  return v;
}

function args(inner: string): { parts: string[]; alpha: string | null } {
  let body = inner.trim(), alpha: string | null = null;
  const slash = body.indexOf("/");
  if (slash >= 0) { alpha = body.slice(slash + 1).trim(); body = body.slice(0, slash); }
  const parts = body.includes(",") ? body.split(",").map((s) => s.trim()) : body.trim().split(/\s+/);
  if (alpha == null && parts.length === 4) alpha = parts.pop()!;
  return { parts, alpha };
}

const alphaOf = (a: string | null) => (a == null ? 1 : clamp(num(a, 1), 0, 1));

/**
 * Reads #rgb, #rrggbb(aa), 0xAARRGGBB, rgb()/rgba(), hsl()/hsla() and oklch().
 * Returns null for text that is not one of these (for example a colour name). Throws on bad numbers.
 */
export function parseColor(text: string): RGBA | null {
  const t = text.trim().toLowerCase().replace(/;$/, "");
  if (!t) return null;
  if (/^0x[0-9a-f]{8}$/.test(t)) { // Android: 0xAARRGGBB
    const x = t.slice(2);
    return { r: parseInt(x.slice(2, 4), 16), g: parseInt(x.slice(4, 6), 16), b: parseInt(x.slice(6, 8), 16), a: round(parseInt(x.slice(0, 2), 16) / 255, 3) };
  }
  if (/^#?[0-9a-f]{3,8}$/.test(t) && (t.startsWith("#") || t.length === 6 || t.length === 8)) return hexToRgba(t);
  const m = /^(rgba?|hsla?|oklch)\((.*)\)$/.exec(t);
  if (!m) return null;
  const { parts, alpha } = args(m[2]);
  if (parts.length !== 3) throw new Error(`${m[1]}() needs 3 values, got ${parts.length}.`);
  if (m[1].startsWith("rgb")) {
    return { r: clamp(round(num(parts[0], 255)), 0, 255), g: clamp(round(num(parts[1], 255)), 0, 255), b: clamp(round(num(parts[2], 255)), 0, 255), a: alphaOf(alpha) };
  }
  if (m[1].startsWith("hsl")) {
    return { ...hslToRgb({ h: hue(parts[0]), s: num(parts[1].endsWith("%") ? parts[1] : parts[1] + "%", 100), l: num(parts[2].endsWith("%") ? parts[2] : parts[2] + "%", 100) }), a: alphaOf(alpha) };
  }
  const l = parts[0].endsWith("%") ? num(parts[0], 1) : parseFloat(parts[0]);
  const c = parts[1].endsWith("%") ? num(parts[1], 0.4) : parseFloat(parts[1]);
  const h = parts[2] === "none" ? 0 : hue(parts[2]);
  if ([l, c, h].some(Number.isNaN)) throw new Error("oklch() has a value that is not a number.");
  return { ...oklchToRgb({ l, c, h }), a: alphaOf(alpha) };
}

/* ---------- convert ---------- */

const hex2 = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, "0");

export function toHex(c: RGBA, withAlpha = c.a < 1): string {
  return "#" + hex2(c.r) + hex2(c.g) + hex2(c.b) + (withAlpha ? hex2(c.a * 255) : "");
}

export function rgbToHsl({ r, g, b }: RGBA): HSL {
  const R = r / 255, G = g / 255, B = b / 255;
  const max = Math.max(R, G, B), min = Math.min(R, G, B), d = max - min;
  const l = (max + min) / 2;
  let h = 0, s = 0;
  if (d) {
    s = d / (1 - Math.abs(2 * l - 1));
    h = max === R ? ((G - B) / d) % 6 : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
    h *= 60; if (h < 0) h += 360;
  }
  return { h, s: s * 100, l: l * 100 };
}

export function hslToRgb({ h, s, l }: HSL): Omit<RGBA, "a"> {
  const S = clamp(s, 0, 100) / 100, L = clamp(l, 0, 100) / 100;
  const k = (n: number) => (n + ((h % 360) + 360) % 360 / 30) % 12;
  const a = S * Math.min(L, 1 - L);
  const f = (n: number) => L - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return { r: round(f(0) * 255), g: round(f(8) * 255), b: round(f(4) * 255) };
}

const toLinear = (v: number) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
const fromLinear = (x: number) => 255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);

export function rgbToOklch({ r, g, b }: RGBA): OKLCH {
  const R = toLinear(r), G = toLinear(g), B = toLinear(b);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const Bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const C = Math.hypot(A, Bb);
  let H = (Math.atan2(Bb, A) * 180) / Math.PI; if (H < 0) H += 360;
  return { l: L, c: C, h: C < 1e-4 ? 0 : H };
}

/** OKLCH → linear sRGB (may be outside 0..1). */
function oklchToLinear({ l: L, c: C, h: H }: OKLCH): [number, number, number] {
  const a = C * Math.cos((H * Math.PI) / 180), b = C * Math.sin((H * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
}

/** Within sRGB, allowing `eps` of rounding error (typed OKLCH values are rounded). */
const inGamut = (rgb: number[], eps = 2e-3) => rgb.every((v) => v >= -eps && v <= 1 + eps);

/** OKLCH → sRGB. Out-of-range colours keep their lightness and hue, with chroma lowered just enough to fit. */
export function oklchToRgb(o: OKLCH): Omit<RGBA, "a"> {
  let lin = oklchToLinear(o);
  if (!inGamut(lin)) {
    let lo = 0, hi = o.c;
    for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (inGamut(oklchToLinear({ ...o, c: mid }))) lo = mid; else hi = mid; }
    lin = oklchToLinear({ ...o, c: lo });
  }
  const [r, g, b] = lin.map((x) => clamp(round(fromLinear(clamp(x, 0, 1))), 0, 255));
  return { r, g, b };
}

/* ---------- formats ---------- */

export function formats(c: RGBA) {
  const hsl = rgbToHsl(c), ok = rgbToOklch(c);
  const a = c.a < 1 ? ` / ${round(c.a, 3)}` : "";
  const argb = (hex2(c.a * 255) + hex2(c.r) + hex2(c.g) + hex2(c.b)).toUpperCase();
  return {
    hex: toHex(c, false).toUpperCase(),
    hex8: toHex(c, true).toUpperCase(),
    rgb: `rgb(${c.r} ${c.g} ${c.b}${a})`,
    rgbLegacy: c.a < 1 ? `rgba(${c.r}, ${c.g}, ${c.b}, ${round(c.a, 3)})` : `rgb(${c.r}, ${c.g}, ${c.b})`,
    hsl: `hsl(${round(hsl.h)} ${round(hsl.s, 1)}% ${round(hsl.l, 1)}%${a})`,
    oklch: `oklch(${round(ok.l * 100, 1)}% ${round(ok.c, 3)} ${round(ok.h, 1)}${a})`,
    android: `#${argb}`,
    compose: `Color(0x${argb})`,
    swift: `UIColor(red: ${round(c.r / 255, 3)}, green: ${round(c.g / 255, 3)}, blue: ${round(c.b / 255, 3)}, alpha: ${round(c.a, 3)})`,
  };
}

/* ---------- contrast ---------- */

export function luminance({ r, g, b }: RGBA): number {
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

/** WCAG 2 contrast ratio, 1..21. Alpha is ignored. */
export function contrast(a: RGBA, b: RGBA): number {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

export function wcag(ratio: number) {
  return { aa: ratio >= 4.5, aaLarge: ratio >= 3, aaa: ratio >= 7, aaaLarge: ratio >= 4.5 };
}

/* ---------- shades ---------- */

export const SHADE_STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950] as const;
const SHADE_L = [0.971, 0.936, 0.885, 0.808, 0.704, 0.637, 0.577, 0.505, 0.444, 0.396, 0.27];
const SHADE_C = [0.12, 0.25, 0.45, 0.72, 0.92, 1, 0.95, 0.85, 0.7, 0.58, 0.42];

/** A 50–950 scale around the colour's hue, like a design-system palette. */
export function shades(c: RGBA): { step: number; color: RGBA }[] {
  const ok = rgbToOklch(c);
  const peak = Math.max(ok.c, 0.02);
  return SHADE_STEPS.map((step, i) => ({ step, color: { ...oklchToRgb({ l: SHADE_L[i], c: ok.c < 0.02 ? ok.c : peak * SHADE_C[i] * 1.05, h: ok.h }), a: 1 } }));
}

/** Which step of the scale is closest in lightness to the colour itself. */
export function nearestStep(c: RGBA): number {
  const l = rgbToOklch(c).l;
  let best = 0;
  SHADE_L.forEach((x, i) => { if (Math.abs(x - l) < Math.abs(SHADE_L[best] - l)) best = i; });
  return SHADE_STEPS[best];
}

/* ---------- detect ---------- */

export function detectColor(text: string): { score: number; note: string } | null {
  const t = text.trim();
  if (t.length > 80 || t.includes("\n")) return null;
  if (!/^(#[0-9a-f]{3,8}|0x[0-9a-f]{8}|(rgba?|hsla?|oklch)\(.*\))$/i.test(t)) return null;
  try {
    const c = parseColor(t);
    if (!c) return null;
    return { score: 0.8, note: `Colour ${toHex(c).toUpperCase()}` };
  } catch { return null; }
}
