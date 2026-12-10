import { describe, expect, it } from "vitest";
import {
  SAMPLE_KHQR, buildKhqr, checkAmount, checkCrc, cleanInput, crc16, crc16CharCodes, crcHex, fieldDef, fixCrc, formatAmount,
  inputFromSummary, meaning, normalizeAmount, parseKhqr, relTime, summarize, tlv, validate, type KhqrInput,
} from "./khqr";

const base: KhqrInput = {
  type: "individual",
  accountId: "john_smith@devb",
  merchantName: "John Smith",
  merchantCity: "Phnom Penh",
  currency: "KHR",
};

describe("crc16", () => {
  it("matches the CRC-16/CCITT-FALSE check value", () => {
    expect(crc16("123456789")).toBe(0x29b1);
    expect(crcHex(0x29b1)).toBe("29B1");
    expect(crcHex(0x00a)).toBe("000A");
  });
  it("is over UTF-8 bytes, and the char-code variant differs only for non-ASCII", () => {
    expect(crc16CharCodes("123456789")).toBe(0x29b1);
    expect(crc16("ភ្នំពេញ")).not.toBe(crc16CharCodes("ភ្នំពេញ"));
  });
  it("handles an empty string (init value)", () => {
    expect(crc16("")).toBe(0xffff);
  });
});

describe("tlv", () => {
  it("encodes with a 2-digit length", () => {
    expect(tlv("59", "John")).toBe("5904John");
    expect(tlv("54", "")).toBe("5400");
    expect(() => tlv("62", "x".repeat(100))).toThrow(/at most 99/);
  });
});

describe("build and parse", () => {
  it("builds a static individual KHQR without amount", () => {
    const r = buildKhqr(base);
    expect(r.issues.filter((i) => i.level === "err")).toEqual([]);
    const s = r.text!;
    expect(s.startsWith("00020101021129190015john_smith@devb52045999530311658")).toBe(true);
    expect(s).not.toContain("5404");
    expect(checkCrc(s).ok).toBe(true);
    const p = parseKhqr(s);
    expect(p.error).toBeNull();
    expect(p.fields.map((f) => f.id)).toEqual(["00", "01", "29", "52", "53", "58", "59", "60", "63"]);
    expect(p.fields[p.fields.length - 1].length).toBe(4);
    expect(validate(p.fields)).toEqual([]);
  });

  it("round-trips a dynamic merchant KHQR with every optional field", () => {
    const inp: KhqrInput = {
      type: "merchant", accountId: "coffee_shop@aclb", merchantId: "M-001", bank: "ACLEDA Bank",
      merchantName: "Coffee Shop", merchantCity: "Siem Reap", currency: "USD", amount: "2.75", mcc: "5814",
      billNumber: "B-77", mobileNumber: "85512345678", storeLabel: "Store 1", terminalLabel: "POS-2", purpose: "Coffee",
      altLanguage: "km", altName: "ហាងកាហ្វេ", altCity: "សៀមរាប",
      createdMs: 1_800_000_000_000, expiresMs: 1_800_000_900_000,
    };
    const { text } = buildKhqr(inp);
    expect(text).toBeTruthy();
    expect(checkCrc(text!).ok).toBe(true);
    const p = parseKhqr(text!);
    expect(p.error).toBeNull();
    expect(p.unit).toBe("chars");
    const s = summarize(p.fields);
    expect(s).toMatchObject({
      accountType: "merchant", accountId: "coffee_shop@aclb", merchantId: "M-001", bank: "ACLEDA Bank",
      merchantName: "Coffee Shop", merchantCity: "Siem Reap", amount: "2.75", currency: "USD", currencyNum: "840", dynamic: true,
      mcc: "5814", billNumber: "B-77", mobileNumber: "85512345678", storeLabel: "Store 1", terminalLabel: "POS-2", purpose: "Coffee",
      altLanguage: "km", altName: "ហាងកាហ្វេ", altCity: "សៀមរាប", createdMs: 1_800_000_000_000, expiresMs: 1_800_000_900_000,
    });
    expect(validate(p.fields, 1_800_000_000_000)).toEqual([]);
    // rebuilding from the summary gives the same string
    const again = buildKhqr({ ...inputFromSummary(s), createdMs: s.createdMs!, expiresMs: s.expiresMs! });
    expect(again.text).toBe(text);
    // field order follows the KHQR SDK, CRC last
    expect(p.fields.map((f) => f.id)).toEqual(["00", "01", "30", "52", "53", "54", "58", "59", "60", "62", "64", "99", "63"]);
  });

  it("names nested fields and keeps positions absolute", () => {
    const p = parseKhqr(SAMPLE_KHQR);
    const acc = p.fields.find((f) => f.id === "29")!;
    expect(acc.name).toBe("Individual account (Bakong)");
    expect(acc.children!.map((c) => [c.id, c.name])).toEqual([["00", "Bakong account ID"], ["02", "Acquiring bank"]]);
    expect(SAMPLE_KHQR.slice(acc.children![0].pos, acc.children![0].pos + 4)).toBe("0016");
    const ts = p.fields.find((f) => f.id === "99")!;
    expect(ts.children!.map((c) => c.name)).toEqual(["Creation timestamp", "Expiration timestamp"]);
  });

  it("validates builder input", () => {
    const errs = (i: Partial<KhqrInput>) => buildKhqr({ ...base, ...i }).issues.filter((x) => x.level === "err").map((x) => x.field);
    expect(errs({ accountId: "nobank" })).toEqual(["accountId"]);
    expect(errs({ accountId: "" })).toEqual(["accountId"]);
    expect(errs({ amount: "1.5", currency: "KHR" })).toEqual(["amount"]);
    expect(errs({ amount: "1.555", currency: "USD" })).toEqual(["amount"]);
    expect(errs({ amount: "0", currency: "USD" })).toEqual(["amount"]);
    expect(errs({ amount: "15,000", currency: "KHR" })).toEqual([]);
    expect(errs({ mcc: "59" })).toEqual(["mcc"]);
    expect(errs({ merchantName: " " })).toEqual(["merchantName"]);
    const w = buildKhqr({ ...base, merchantName: "A very long merchant name here" });
    expect(w.text).toBeTruthy();
    expect(w.issues).toEqual([expect.objectContaining({ field: "merchantName", level: "warn" })]);
    const m = buildKhqr({ ...base, type: "merchant" });
    expect(m.issues.map((i) => i.field)).toEqual(["merchantId", "bank"]);
  });

  it("writes amount and timestamps only for dynamic QR", () => {
    const st = buildKhqr({ ...base, createdMs: 1, expiresMs: 2 }).text!;
    expect(parseKhqr(st).fields.map((f) => f.id)).not.toContain("99");
    const dy = buildKhqr({ ...base, amount: "15000", createdMs: 1_800_000_000_000, expiresMs: 1_800_000_900_000 }).text!;
    expect(dy).toContain("010212");
    expect(dy).toContain("540515000");
    expect(dy).toContain("99340013180000000000001131800000900000");
  });
});

describe("broken strings", () => {
  const good = buildKhqr({ ...base, amount: "100" }).text!;

  it("reports a length that runs past the end", () => {
    const cut = good.slice(0, good.indexOf("5910") + 10);
    const p = parseKhqr(cut);
    const pos = cut.indexOf("5910");
    expect(p.error).toBe(`Field 59 at position ${pos} says length 10 but only 6 characters remain.`);
    expect(p.errorPos).toBe(pos);
    expect(p.fields.map((f) => f.id)).toContain("58");
  });
  it("reports a non-numeric ID or length", () => {
    expect(parseKhqr("000201XY02ab").error).toBe('Position 6: expected a 2-digit field ID, found "XY".');
    expect(parseKhqr("00020101x2").error).toBe('Field 01 at position 6: length "x2" is not a 2-digit number.');
    expect(parseKhqr("00020101").error).toMatch(/^Position 6: "01" is too short/);
    expect(parseKhqr("000201010").error).toBe('Position 6: "010" is too short to be a field (a field needs a 2-digit ID and a 2-digit length).');
  });
  it("reports bad nested TLV as a field problem but still parses the top level", () => {
    const s = fixCrc("000201010211" + tlv("29", "0099abc") + "5303116" + "5802KH" + "5904Test" + "6002PP");
    const p = parseKhqr(s);
    expect(p.error).toBeNull();
    const f = p.fields.find((x) => x.id === "29")!;
    expect(f.children).toBeUndefined();
    expect(f.nestedError).toBe("Field 29.00 at position 16 says length 99 but only 3 characters remain.");
    expect(validate(p.fields).some((i) => i.level === "err" && i.msg === f.nestedError)).toBe(true);
  });
  it("keeps unknown tags", () => {
    const s = fixCrc("000201010211" + tlv("29", tlv("00", "a@b")) + "5303840" + "5802KH" + "5904Test" + "6002PP" + tlv("77", "hello"));
    const p = parseKhqr(s);
    const u = p.fields.find((f) => f.id === "77")!;
    expect(u).toMatchObject({ name: "Unknown", known: "unknown", value: "hello" });
    expect(fieldDef("15").name).toBe("Card network account (UnionPay)");
    expect(fieldDef("05", "62").name).toBe("Reference label");
    expect(fieldDef("44", "62").known).toBe("unknown");
  });
  it("falls back to UTF-8 byte lengths when character lengths do not fit", () => {
    const name = "ហាង";
    const bytes = new TextEncoder().encode(name).length;
    const s = fixCrc("000201010211" + tlv("29", tlv("00", "a@b")) + "5303116" + "5802KH" + "59" + String(bytes).padStart(2, "0") + name + "6010Phnom Penh");
    const p = parseKhqr(s);
    expect(p.error).toBeNull();
    expect(p.unit).toBe("bytes");
    expect(p.fields.find((f) => f.id === "59")!.value).toBe(name);
  });
});

describe("crc check and fix", () => {
  it("detects a wrong CRC and fixes it", () => {
    const bad = SAMPLE_KHQR.slice(0, -4) + "0000";
    const c = checkCrc(bad);
    expect(c).toMatchObject({ present: true, ok: false, found: "0000", expected: SAMPLE_KHQR.slice(-4) });
    expect(fixCrc(bad)).toBe(SAMPLE_KHQR);
  });
  it("accepts lowercase hex", () => {
    expect(checkCrc(SAMPLE_KHQR.slice(0, -4) + SAMPLE_KHQR.slice(-4).toLowerCase()).ok).toBe(true);
  });
  it("adds a missing CRC field", () => {
    const body = SAMPLE_KHQR.slice(0, -8);
    expect(checkCrc(body).present).toBe(false);
    expect(fixCrc(body)).toBe(SAMPLE_KHQR);
    expect(fixCrc(body + "6304")).toBe(SAMPLE_KHQR);
  });
  it("recognises the per-character CRC variant for non-ASCII text", () => {
    const body = "000201010211" + tlv("29", tlv("00", "a@b")) + "5303116" + "5802KH" + tlv("59", "ហាង") + "6002PP6304";
    const s = body + crcHex(crc16CharCodes(body));
    expect(checkCrc(s)).toMatchObject({ ok: true, charCodeVariant: true });
  });
});

describe("sample and helpers", () => {
  it("sample is a valid dynamic KHQR that expires in 2030", () => {
    expect(checkCrc(SAMPLE_KHQR).ok).toBe(true);
    const p = parseKhqr(SAMPLE_KHQR);
    expect(p.error).toBeNull();
    const s = summarize(p.fields);
    expect(s).toMatchObject({ accountId: "dev_toolbox@aclb", merchantName: "DevToolbox Test", merchantCity: "Phnom Penh", amount: "1.50", currency: "USD", dynamic: true });
    expect(new Date(s.expiresMs!).getUTCFullYear()).toBe(2030);
    expect(validate(p.fields, Date.UTC(2026, 11, 10))).toEqual([]);
  });
  it("validate flags content problems", () => {
    const s = fixCrc("000201010212" + tlv("29", tlv("00", "nobank")) + "5303999" + "5802TH" + tlv("59", "x".repeat(26)));
    const msgs = validate(parseKhqr(s).fields).map((i) => i.msg);
    expect(msgs).toEqual(expect.arrayContaining([
      'Bakong account ID "nobank" is not in the name@bank form.',
      'Currency "999" is not KHR (116) or USD (840).',
      "Dynamic QR (01 = 12) has no amount (54).",
      'Country code is "TH", expected "KH".',
      "Merchant name is 26 characters, the limit is 25.",
      "Merchant city (60) is missing.",
      "Merchant category code (52) is missing.",
    ]));
  });
  it("validate flags expiry", () => {
    const p = parseKhqr(SAMPLE_KHQR);
    expect(validate(p.fields, Date.UTC(2031, 0, 1)).map((i) => i.msg)).toContain("This QR expired 2030-01-01 00:00 UTC.");
  });
  it("formats and checks amounts", () => {
    expect(formatAmount("15000", "KHR")).toBe("15,000");
    expect(formatAmount("1.5", "USD")).toBe("1.50");
    expect(formatAmount("1234.5", "USD")).toBe("1,234.50");
    expect(normalizeAmount(" 1,000 ")).toBe("1000");
    expect(checkAmount("abc", "USD")).toMatch(/not a plain number/);
    expect(checkAmount("10.25", "USD")).toBeNull();
  });
  it("explains common values", () => {
    const p = parseKhqr(SAMPLE_KHQR);
    const m = (id: string) => meaning(p.fields.find((f) => f.id === id)!);
    expect(m("01")).toMatch(/Dynamic/);
    expect(m("53")).toBe("USD");
    expect(m("58")).toBe("Cambodia");
  });
  it("cleans pasted input", () => {
    expect(cleanInput(`  "${SAMPLE_KHQR}"\n`)).toBe(SAMPLE_KHQR);
  });
});

describe("relTime", () => {
  it("describes past and future", () => {
    const now = Date.UTC(2026, 11, 10);
    expect(relTime(now + 10_000, now)).toBe("just now");
    expect(relTime(now - 5 * 6e4, now)).toBe("5 minutes ago");
    expect(relTime(now + 36e5, now)).toBe("in 1 hour");
    expect(relTime(Date.UTC(2030, 0, 1), now)).toBe("in 3 years");
  });
});
