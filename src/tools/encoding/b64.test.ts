import { describe, expect, it } from "vitest";
import { b64DecodedSize, decodeB64, decodeB64Head, decodeInput, encodeB64, hexDump, isB64Shape, percentDecodeBytes, printableRatio, tryUtf8 } from "./b64";
import { utf8Decode, utf8Encode } from "../../lib/bytes";
import * as D from "./detect";


describe("encodeB64", () => {
  const b = utf8Encode("Subjects?>>~ សួស្តី");
  it("supports URL-safe, no padding and MIME wrap", () => {
    expect(encodeB64(b)).toBe(Buffer.from(b).toString("base64"));
    expect(encodeB64(b, { urlSafe: true, noPad: true })).toBe(Buffer.from(b).toString("base64url"));
    const long = encodeB64(new Uint8Array(200), { wrap: true });
    expect(long.split("\n").map((l) => l.length)).toEqual([76, 76, 76, 40]);
  });
});

describe("decodeB64", () => {
  it("accepts standard, URL-safe, unpadded, whitespace and data URIs", () => {
    const text = "hello?>~ world";
    const std = Buffer.from(text).toString("base64");
    const url = Buffer.from(text).toString("base64url");
    expect(utf8Decode(decodeB64(std).bytes)).toBe(text);
    const r = decodeB64(url);
    expect(utf8Decode(r.bytes)).toBe(text);
    expect(r.info).toMatchObject({ urlSafe: true, padded: false, unpadded: true });
    expect(utf8Decode(decodeB64(std.replace(/(.{4})/g, "$1\n ")).bytes)).toBe(text);
    expect(decodeB64(" data:text/plain;base64," + std).info.dataUri).toBe("text/plain;base64");
  });
  it("explains errors with a position", () => {
    expect(() => decodeB64("abcd!efg")).toThrow(/Position 5: "!"/);
    expect(() => decodeB64("ab\ncd e*fg")).toThrow(/Position 8/);
    expect(() => decodeB64("abc%3D")).toThrow(/URL-encoded/);
    expect(() => decodeB64("ab=cd")).toThrow(/only appear at the end/);
    expect(() => decodeB64("abcde")).toThrow(/Wrong length/);
    expect(() => decodeB64("ab+c-d__")).toThrow(/Mixes/);
  });
});

describe("decodeInput", () => {
  it("reads data URIs, raw Base64 and SVG markup", () => {
    const png = decodeInput("data:image/png;base64," + D.SAMPLE_PNG);
    expect(png.declaredMime).toBe("image/png");
    expect(png.source).toBe("data-uri");
    expect(png.bytes.length).toBe(462);
    expect(decodeInput(D.SAMPLE_PNG).source).toBe("base64");
    const svg = decodeInput("data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%2F%3E");
    expect(utf8Decode(svg.bytes)).toBe('<svg xmlns="http://www.w3.org/2000/svg"/>');
    expect(decodeInput("  <svg></svg>").source).toBe("markup");
    expect(() => decodeInput("data:image/png;base64,")).toThrow(/no content/);
    expect(() => decodeInput("not base64!")).toThrow(/Position 11: "!"/);
    expect(() => decodeB64("  data:text/plain;base64,SGV*")).toThrow(/Position 29/);
  });
  it("percent-decodes binary bytes and Unicode", () => {
    expect(Array.from(percentDecodeBytes("%FF%00a"))).toEqual([255, 0, 97]);
    expect(utf8Decode(percentDecodeBytes("ក%20x"))).toBe("ក x");
  });
});

describe("helpers", () => {
  it("tryUtf8 rejects invalid UTF-8", () => {
    expect(tryUtf8(new Uint8Array([0xe1, 0x9e, 0x80]))).toBe("ក");
    expect(tryUtf8(new Uint8Array([0xff, 0xfe]))).toBeNull();
  });
  it("printableRatio", () => {
    expect(printableRatio("hello\nworld")).toBe(1);
    expect(printableRatio("a\u0000\u0001b")).toBe(0.5);
  });
  it("shape, head and size", () => {
    expect(isB64Shape("SGVsbG8gd29ybGQ=")).toBe(true);
    expect(isB64Shape("not base64!")).toBe(false);
    const big = Buffer.from("%PDF-1.7 " + "x".repeat(5000)).toString("base64");
    expect(utf8Decode(decodeB64Head(big, 12)!)).toBe("%PDF-1.7 ");
    expect(b64DecodedSize(big)).toBe(5009);
  });
  it("hexDump", () => {
    expect(hexDump(utf8Encode("ABC"))).toBe("00000000  41 42 43" + " ".repeat(39) + "  ABC");
  });
});

describe("base64-text detect", () => {
  const d = D.detectText;
  it("claims Base64 of readable text and quotes it", () => {
    const r = d(Buffer.from("Hello from the Bakong API, user 123").toString("base64"));
    expect(r?.score).toBe(0.6);
    expect(r?.note).toContain("Hello from");
    expect(d(Buffer.from('{"user":"dara","amount":100}').toString("base64url"))?.score).toBe(0.6);
  });
  it("leaves other things alone", () => {
    expect(d("eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJl")).toBeNull();
    expect(d("-----BEGIN PUBLIC KEY-----\nMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA\n-----END PUBLIC KEY-----")).toBeNull();
    expect(d("deadbeefcafebabe")).toBeNull();
    expect(d("1700000000")).toBeNull();
    expect(d("password")).toBeNull();
    expect(d(Buffer.from([0, 1, 2, 3, 250, 251, 252, 253, 254]).toString("base64"))).toBeNull();
    expect(d("Hello")).toBeNull();
  });
  it("detects its own sample", () => {
    expect(d(D.SAMPLE_B64_TEXT)?.score).toBe(0.6);
  });
});

describe("base64-image / base64-file detect", () => {
  const img = D.detectImage;
  const file = D.detectFile;
  it("image claims data:image URIs and image Base64", () => {
    expect(img("data:image/png;base64,iVBORw0KGgo=")?.score).toBe(0.95);
    expect(img("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==")?.score).toBe(0.9);
    expect(img("/9j/4AAQSkZJRgABAQAAAQABAAD")?.score).toBe(0.9);
    expect(img("SGVsbG8gd29ybGQ=")).toBeNull();
    expect(img("data:image/png;base64," + D.SAMPLE_PNG)?.score).toBeGreaterThanOrEqual(0.9);
  });
  it("file claims long Base64 of known binary formats", () => {
    const pdf = Buffer.from("%PDF-1.7\n" + "stream ".repeat(60)).toString("base64");
    expect(file(pdf)).toMatchObject({ score: 0.85 });
    expect(file(pdf)?.note).toContain("PDF");
    const zip = Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), Buffer.from("[Content_Types].xml word/document.xml" + "x".repeat(200))]).toString("base64");
    expect(file(zip)?.note).toContain("Word");
    expect(file(pdf.slice(0, 100))).toBeNull();
    expect(file(Buffer.from("plain text ".repeat(40)).toString("base64"))).toBeNull();
    expect(file(D.SAMPLE_PDF)?.score).toBe(0.85);
  });
});
