import { describe, expect, it } from "vitest";
import { imageSize, parseDataUri, sniff } from "./sniff";
import { b64ToBytes, utf8Encode } from "../../lib/bytes";

const PNG_1x1 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const GIF_1x1 = "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
const bytes = (...a: number[]) => new Uint8Array(a);
const ascii = (s: string) => Array.from(s, (c) => c.charCodeAt(0));
const pad = (a: number[], n: number) => [...a, ...new Array(Math.max(0, n - a.length)).fill(0)];

describe("sniff", () => {
  it("detects images", () => {
    expect(sniff(b64ToBytes(PNG_1x1)).ext).toBe("png");
    expect(sniff(b64ToBytes(GIF_1x1)).ext).toBe("gif");
    expect(sniff(bytes(0xff, 0xd8, 0xff, 0xe0)).ext).toBe("jpg");
    expect(sniff(bytes(...ascii("RIFF"), 0, 0, 0, 0, ...ascii("WEBPVP8 "))).ext).toBe("webp");
    expect(sniff(bytes(...pad([...ascii("BM"), 0x46, 0, 0, 0], 30))).ext).toBe("bmp");
    expect(sniff(bytes(0, 0, 1, 0, 1, 0, 16, 16)).ext).toBe("ico");
    expect(sniff(utf8Encode('<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg"/>')).mime).toBe("image/svg+xml");
    expect(sniff(bytes(0, 0, 0, 0x1c, ...ascii("ftypavif"))).ext).toBe("avif");
  });
  it("detects documents and archives", () => {
    expect(sniff(utf8Encode("%PDF-1.7\n%âãÏÓ")).ext).toBe("pdf");
    expect(sniff(bytes(0x50, 0x4b, 3, 4, ...ascii("....[Content_Types].xml....word/document.xml"))).ext).toBe("docx");
    expect(sniff(bytes(0x50, 0x4b, 3, 4, ...ascii("....[Content_Types].xml....xl/workbook.xml"))).ext).toBe("xlsx");
    expect(sniff(bytes(0x50, 0x4b, 3, 4, ...ascii("....hello.txt"))).ext).toBe("zip");
    expect(sniff(bytes(0x1f, 0x8b, 8, 0)).ext).toBe("gz");
  });
  it("detects text kinds", () => {
    expect(sniff(utf8Encode('{"a": [1, 2]}')).ext).toBe("json");
    expect(sniff(utf8Encode("<!DOCTYPE html><html></html>")).ext).toBe("html");
    expect(sniff(utf8Encode("hello ສະບາຍດີ សួស្តី")).ext).toBe("txt");
    expect(sniff(utf8Encode("-----BEGIN CERTIFICATE-----\nMIIB")).ext).toBe("pem");
    expect(sniff(bytes(0xfe, 0xff, 0x00, 0x41, 0x01, 0x02, 0x03)).ext).toBe("bin");
    expect(sniff(new Uint8Array(0)).label).toBe("Empty");
  });
  it("detects a whole DER structure", () => {
    expect(sniff(bytes(0x30, 0x82, 0x00, 0x02, 0x05, 0x00)).ext).toBe("der");
    expect(sniff(bytes(0x30, 0x82, 0x00, 0x09, 0x05, 0x00)).ext).not.toBe("der");
  });
});

describe("imageSize", () => {
  it("reads PNG and GIF headers", () => {
    expect(imageSize(b64ToBytes(PNG_1x1))).toEqual({ width: 1, height: 1 });
    expect(imageSize(b64ToBytes(GIF_1x1))).toEqual({ width: 1, height: 1 });
  });
  it("finds the JPEG frame header after other segments", () => {
    const jpg = bytes(0xff, 0xd8, 0xff, 0xe0, 0, 16, ...ascii("JFIF"), 0, 1, 1, 0, 0, 1, 0, 1, 0, 0,
      0xff, 0xc4, 0, 4, 0, 0, 0xff, 0xc0, 0, 17, 8, 0, 32, 0, 64, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1);
    expect(imageSize(jpg)).toEqual({ width: 64, height: 32 });
  });
  it("reads BMP, WebP VP8X and SVG sizes", () => {
    const bmp = pad([...ascii("BM"), 0x46, 0, 0, 0, 0, 0, 0, 0, 0x36, 0, 0, 0, 40, 0, 0, 0, 200, 0, 0, 0, 0x38, 0xff, 0xff, 0xff], 54);
    expect(imageSize(bytes(...bmp))).toEqual({ width: 200, height: 200 });
    const webp = bytes(...ascii("RIFF"), 0, 0, 0, 0, ...ascii("WEBPVP8X"), 10, 0, 0, 0, 0, 0, 0, 0, 0x1f, 0x03, 0, 0xc7, 0, 0);
    expect(imageSize(webp)).toEqual({ width: 800, height: 200 });
    expect(imageSize(utf8Encode('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="16px"></svg>'))).toEqual({ width: 24, height: 16 });
    expect(imageSize(utf8Encode('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 32"></svg>'))).toEqual({ width: 48, height: 32 });
  });
  it("returns null for non-images", () => {
    expect(imageSize(utf8Encode("%PDF-1.4"))).toBeNull();
  });
});

describe("parseDataUri", () => {
  it("splits data URIs", () => {
    expect(parseDataUri("data:image/png;base64,iVBOR")).toEqual({ mime: "image/png", base64: true, payload: "iVBOR" });
    expect(parseDataUri("data:image/svg+xml;charset=utf-8,%3Csvg%3E")).toEqual({ mime: "image/svg+xml", base64: false, payload: "%3Csvg%3E" });
    expect(parseDataUri("data:,hello")).toEqual({ mime: "text/plain", base64: false, payload: "hello" });
    expect(parseDataUri("iVBOR")).toBeNull();
  });
});
