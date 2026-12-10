import { describe, expect, it } from "vitest";
import { bitLength, formatBigInt, formatBinary, formatDecimal, formatHex, formatLiteral, parseBigInt, parseBinary, parseDecimal, parseHex, parseLiteral, twosComplement } from "./hex";
import { utf8Encode } from "../../lib/bytes";
import * as D from "./detect";

const b = utf8Encode("Hé");
const arr = (u: Uint8Array) => Array.from(u);

describe("hex", () => {
  it("formats with separators and case", () => {
    expect(formatHex(b)).toBe("48c3a9");
    expect(formatHex(b, "space", true)).toBe("48 C3 A9");
    expect(formatHex(b, "colon")).toBe("48:c3:a9");
  });
  it("parses common hex spellings", () => {
    for (const s of ["48c3a9", "48 C3 A9", "48:c3:a9", "0x48 0xc3 0xa9", "0x48c3a9", "\\x48\\xc3\\xa9", "48-c3-a9\n"]) expect(arr(parseHex(s))).toEqual([0x48, 0xc3, 0xa9]);
    expect(() => parseHex("48c")).toThrow(/Odd number/);
    expect(() => parseHex("4g")).toThrow(/"g"/);
    expect(() => parseHex("48 c 3a1")).toThrow(/Group "c"/);
  });
});

describe("binary and decimal", () => {
  it("round-trips binary", () => {
    expect(formatBinary(b)).toBe("01001000 11000011 10101001");
    expect(arr(parseBinary("01001000 11000011 10101001"))).toEqual(arr(b));
    expect(() => parseBinary("0101")).toThrow(/multiple of 8/);
    expect(() => parseBinary("0102 0000")).toThrow(/"2"/);
  });
  it("formats and parses signed and unsigned bytes", () => {
    expect(formatDecimal(b)).toBe("[72, 195, 169]");
    expect(formatDecimal(b, true)).toBe("[72, -61, -87]");
    expect(arr(parseDecimal("[72, -61, -87]"))).toEqual(arr(b));
    expect(arr(parseDecimal("72 195 169"))).toEqual(arr(b));
    expect(() => parseDecimal("72, 300")).toThrow(/Item 2: 300/);
    expect(() => parseDecimal("72, x")).toThrow(/Item 2/);
  });
});

describe("code literals", () => {
  it("formats per language", () => {
    expect(formatLiteral(b, "c")).toBe("unsigned char data[3] = { 0x48, 0xc3, 0xa9 };");
    expect(formatLiteral(b, "java")).toBe("byte[] data = { 0x48, (byte) 0xc3, (byte) 0xa9 };");
    expect(formatLiteral(b, "kotlin")).toBe("val data = byteArrayOf(0x48, 0xc3.toByte(), 0xa9.toByte())");
    expect(formatLiteral(b, "python")).toBe('b"\\x48\\xc3\\xa9"');
    expect(formatLiteral(new Uint8Array(0), "c")).toBe("unsigned char data[0] = {};");
  });
  it("parses every format it writes, and hand-written ones", () => {
    const long = new Uint8Array(40).map((_, i) => i * 7);
    for (const lang of ["c", "java", "kotlin", "csharp", "js", "python"] as const) {
      expect(arr(parseLiteral(formatLiteral(b, lang)))).toEqual(arr(b));
      expect(arr(parseLiteral(formatLiteral(long, lang, true)))).toEqual(arr(long));
    }
    expect(arr(parseLiteral("new byte[] { 72, -61, -87 }"))).toEqual(arr(b));
    expect(arr(parseLiteral("{0x48,0xC3,0xA9}"))).toEqual(arr(b));
    expect(arr(parseLiteral("72, 195, 169"))).toEqual(arr(b));
    expect(() => parseLiteral("{ 0x48, foo }")).toThrow(/Item 2/);
  });
});

describe("number bases", () => {
  it("parses with prefixes, signs and separators", () => {
    expect(parseBigInt("0xDEAD_BEEF", 16)).toBe(3735928559n);
    expect(parseBigInt("1 000 000", 10)).toBe(1000000n);
    expect(parseBigInt("-0b1010", 2)).toBe(-10n);
    expect(parseBigInt("0o777", 8)).toBe(511n);
    expect(parseBigInt("123456789012345678901234567890", 10)).toBe(123456789012345678901234567890n);
    expect(() => parseBigInt("12a", 10)).toThrow(/"a" is not a decimal digit/);
    expect(() => parseBigInt("102", 2)).toThrow(/binary/);
    expect(() => parseBigInt("", 16)).toThrow(/Enter/);
  });
  it("formats and groups", () => {
    expect(formatBigInt(255n, 16, { upper: true })).toBe("FF");
    expect(formatBigInt(-255n, 2)).toBe("-11111111");
    expect(formatBigInt(1234567n, 10, { group: true })).toBe("1,234,567");
    expect(formatBigInt(0xdeadbeefn, 2, { group: true })).toBe("1101 1110 1010 1101 1011 1110 1110 1111");
  });
  it("two's complement and bit length", () => {
    expect(twosComplement(0xffffffffn, 32)).toEqual({ signed: -1n, unsigned: 0xffffffffn });
    expect(twosComplement(-1n, 8)).toEqual({ signed: -1n, unsigned: 255n });
    expect(twosComplement(256n, 8)).toBeNull();
    expect(bitLength(255n)).toBe(8);
    expect(bitLength(0n)).toBe(1);
  });
});

describe("hex-converter detect", () => {
  const d = D.detectHex;
  it("claims hex strings only", () => {
    expect(d("48656c6c6f20776f726c64")?.score).toBe(0.55);
    expect(d("48 65 6C 6C 6F")?.score).toBe(0.55);
    expect(d("de:ad:be:ef")?.score).toBe(0.55);
    expect(d("0xDEADBEEF")?.score).toBe(0.55);
    expect(d("48656c6c6f20776f726c64")?.note).toContain("Hello world");
    expect(d("1700000000")).toBeNull();
    expect(d("abc")).toBeNull();
    expect(d("deadbee")).toBeNull();
    expect(d("550e8400-e29b-41d4-a716-446655440000")).toBeNull();
    expect(d(D.SAMPLE_HEX)?.score).toBe(0.55);
  });
});
