import { describe, expect, it } from "vitest";
import { contrast, detectColor, formats, hslToRgb, nearestStep, oklchToRgb, parseColor, rgbToHsl, rgbToOklch, shades, toHex } from "./color";

describe("parseColor", () => {
  it("reads hex in every length", () => {
    expect(parseColor("#f80")).toEqual({ r: 255, g: 136, b: 0, a: 1 });
    expect(parseColor("#4F46E5")).toEqual({ r: 79, g: 70, b: 229, a: 1 });
    expect(parseColor("4f46e5")).toEqual({ r: 79, g: 70, b: 229, a: 1 });
    expect(parseColor("#4f46e580")?.a).toBeCloseTo(0.502, 3);
    expect(parseColor("0x804F46E5")).toEqual({ r: 79, g: 70, b: 229, a: 0.502 });
  });
  it("reads rgb, hsl and oklch, comma or space syntax", () => {
    expect(parseColor("rgb(79, 70, 229)")).toEqual({ r: 79, g: 70, b: 229, a: 1 });
    expect(parseColor("rgba(79,70,229,0.5)")?.a).toBe(0.5);
    expect(parseColor("rgb(79 70 229 / 50%)")?.a).toBe(0.5);
    expect(parseColor("rgb(100% 0% 0%)")).toEqual({ r: 255, g: 0, b: 0, a: 1 });
    expect(parseColor("hsl(0 100% 50%)")).toEqual({ r: 255, g: 0, b: 0, a: 1 });
    expect(parseColor("hsl(120, 100%, 25%)")).toEqual({ r: 0, g: 128, b: 0, a: 1 });
    expect(parseColor("hsl(0.5turn 100% 50%)")).toEqual({ r: 0, g: 255, b: 255, a: 1 });
    const ok = parseColor("oklch(62.8% 0.2577 29.23)")!;
    expect([ok.r, ok.g, ok.b]).toEqual([255, 0, 0]);
  });
  it("returns null for other text and throws on bad numbers", () => {
    expect(parseColor("rebeccapurple")).toBeNull();
    expect(parseColor("#12")).toBeNull();
    expect(() => parseColor("rgb(1, 2)")).toThrow(/3 values/);
  });
});

describe("conversions", () => {
  it("round-trips HSL", () => {
    for (const hex of ["#4f46e5", "#10b981", "#f59e0b", "#000000", "#ffffff", "#7f7f7f"]) {
      const c = parseColor(hex)!;
      expect(toHex({ ...hslToRgb(rgbToHsl(c)), a: 1 })).toBe(hex);
    }
  });
  it("round-trips OKLCH", () => {
    for (const hex of ["#4f46e5", "#10b981", "#e11d48", "#000000", "#ffffff"]) {
      const c = parseColor(hex)!;
      expect(toHex({ ...oklchToRgb(rgbToOklch(c)), a: 1 })).toBe(hex);
    }
    expect(rgbToOklch(parseColor("#ffffff")!).l).toBeCloseTo(1, 3);
  });
  it("formats for CSS, Android, Compose and Swift", () => {
    const f = formats(parseColor("#4F46E5")!);
    expect(f.hex).toBe("#4F46E5");
    expect(f.rgb).toBe("rgb(79 70 229)");
    expect(f.rgbLegacy).toBe("rgb(79, 70, 229)");
    expect(f.hsl).toBe("hsl(243 75.4% 58.6%)");
    expect(f.android).toBe("#FF4F46E5");
    expect(f.compose).toBe("Color(0xFF4F46E5)");
    expect(f.oklch).toMatch(/^oklch\(51\.1% 0\.2\d* 27\d(\.\d)?\)$/);
  });
});

describe("contrast and shades", () => {
  it("computes WCAG contrast", () => {
    expect(contrast(parseColor("#000")!, parseColor("#fff")!)).toBeCloseTo(21, 5);
    expect(contrast(parseColor("#777")!, parseColor("#fff")!)).toBeCloseTo(4.48, 2);
  });
  it("builds an 11-step scale from light to dark", () => {
    const s = shades(parseColor("#4f46e5")!);
    expect(s.map((x) => x.step)).toEqual([50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950]);
    const l = s.map((x) => rgbToOklch(x.color).l);
    for (let i = 1; i < l.length; i++) expect(l[i]).toBeLessThan(l[i - 1]);
    expect(nearestStep(parseColor("#4f46e5")!)).toBe(700);
  });
});

describe("detectColor", () => {
  it("claims colour notation", () => {
    expect(detectColor("#4f46e5")?.score).toBe(0.8);
    expect(detectColor("rgb(1 2 3)")).not.toBeNull();
    expect(detectColor("4f46e5")).toBeNull(); // plain hex digits belong to the hex converter
    expect(detectColor("hello")).toBeNull();
  });
});
