import { describe, expect, it } from "vitest";
import { base64ToText, splitLines, textToBase64, textToBytes } from "./b64text";

describe("base64ToText", () => {
  it("decodes UTF-8 text, including Khmer", () => {
    const s = "Coffee Corner · សូមអរគុណ";
    expect(base64ToText(Buffer.from(s).toString("base64")).text).toBe(s);
    expect(base64ToText(Buffer.from(s).toString("base64url")).text).toBe(s);
  });
  it("returns null text for bytes that are not valid UTF-8", () => {
    const r = base64ToText(Buffer.from([0xff, 0xfe, 0x00, 0x81]).toString("base64"));
    expect(r.text).toBeNull();
    expect(r.bytes.length).toBe(4);
  });
  it("reads UTF-16 LE and Latin-1", () => {
    expect(base64ToText(Buffer.from("héllo", "utf16le").toString("base64"), "utf-16le").text).toBe("héllo");
    expect(base64ToText(Buffer.from("café", "latin1").toString("base64"), "windows-1252").text).toBe("café");
  });
  it("throws on invalid Base64", () => {
    expect(() => base64ToText("abc!")).toThrow(/Position 4/);
  });
});

describe("textToBase64", () => {
  it("matches Node for UTF-8, UTF-16 LE and Latin-1", () => {
    const s = "Paid 4.50 USD · សូមអរគុណ 😀";
    expect(textToBase64(s)).toBe(Buffer.from(s).toString("base64"));
    expect(textToBase64(s, "utf-16le")).toBe(Buffer.from(s, "utf16le").toString("base64"));
    expect(textToBase64("café ñ", "windows-1252")).toBe(Buffer.from("café ñ", "latin1").toString("base64"));
  });
  it("applies URL-safe and no-padding options", () => {
    expect(textToBase64("??>", "utf-8", { urlSafe: true, noPad: true })).toBe(Buffer.from("??>").toString("base64url"));
  });
  it("round-trips Windows-1252 extras such as €", () => {
    const b = textToBytes("€", "windows-1252");
    expect([...b]).toEqual([0x80]);
    expect(base64ToText(Buffer.from(b).toString("base64"), "windows-1252").text).toBe("€");
  });
  it("explains characters Latin-1 cannot hold", () => {
    expect(() => textToBytes("ab ស", "windows-1252")).toThrow(/Character 4 “ស”/);
  });
});

describe("splitLines", () => {
  it("keeps one value per non-empty line", () => {
    expect(splitLines("YQ==\r\n\n  Yg== \n")).toEqual(["YQ==", "Yg=="]);
  });
});
