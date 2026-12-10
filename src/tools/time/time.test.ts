import { describe, expect, it } from "vitest";
import {
  allUnits, dayOfYear, detectTimestamp, detectUnit, formatOffset, formatWall, isoInZone, isoWeek, offsetMinutes, parseLocalInput,
  parseTimestamp, relativeTime, rfc2822, toLocalInput, wallTime, wallToEpoch,
} from "./timefmt";
import {
  MAX_UUID, NIL_UUID, SAMPLE_UUID_V7, formatUuid, inspectUuid, joinUuids, makeV7Generator, normalizeUuid, uuidProblem, uuidV4, uuidV7From,
} from "./uuid";

const T = 1_765_335_845; // 2025-12-10T03:04:05Z

describe("unit detection", () => {
  it("picks the unit from the digit count", () => {
    expect(detectUnit(10)).toBe("s");
    expect(detectUnit(9)).toBe("s");
    expect(detectUnit(13)).toBe("ms");
    expect(detectUnit(16)).toBe("us");
    expect(detectUnit(19)).toBe("ns");
  });
  it("parses every unit to the same instant", () => {
    for (const [txt, unit] of [[`${T}`, "s"], [`${T}000`, "ms"], [`${T}000000`, "us"], [`${T}000000000`, "ns"]] as const) {
      const p = parseTimestamp(txt);
      expect(p.unit).toBe(unit);
      expect(p.instant.ms).toBe(T * 1000);
    }
  });
  it("honours a manual unit", () => {
    expect(parseTimestamp(`${T}`, "ms").instant.ms).toBe(T);
    expect(parseTimestamp(`${T}`, "ms").detected).toBe("s");
  });
  it("keeps sub-millisecond precision exactly", () => {
    const p = parseTimestamp("1765335845123456789");
    expect(p.instant.ms).toBe(1765335845123);
    expect(allUnits(p.instant)).toEqual({ s: "1765335845.123456789", ms: "1765335845123", us: "1765335845123456", ns: "1765335845123456789" });
    expect(isoInZone(p.instant, "UTC")).toBe("2025-12-10T03:04:05.123456789Z");
    expect(isoInZone(parseTimestamp("1765335845123456").instant, "UTC")).toBe("2025-12-10T03:04:05.123456Z");
  });
  it("reads fractional seconds, separators, negatives", () => {
    expect(parseTimestamp("1765335845.5").instant.ms).toBe(1765335845500);
    expect(parseTimestamp("1,765,335,845").instant.ms).toBe(T * 1000);
    expect(parseTimestamp("-86400").instant.ms).toBe(-86400000);
    expect(formatWall(parseTimestamp("-1").instant.ms, "UTC")).toBe("1969-12-31 23:59:59");
    expect(allUnits(parseTimestamp("-1.5").instant).s).toBe("-1.5");
  });
  it("rejects out-of-range and junk with a clear message", () => {
    expect(() => parseTimestamp("99999999999999999999999")).toThrow(/Out of range/);
    expect(() => parseTimestamp("hello")).toThrow(/not a number or an ISO 8601/);
    expect(() => parseTimestamp("")).toThrow(/Enter a timestamp/);
  });
});

describe("date strings", () => {
  it("parses ISO 8601 with Z, offsets and fractions", () => {
    expect(parseTimestamp("2025-12-10T03:04:05Z").instant.ms).toBe(T * 1000);
    expect(parseTimestamp("2025-12-10T10:04:05+07:00").instant.ms).toBe(T * 1000);
    expect(parseTimestamp("2025-12-10T10:04:05+0700").instant.ms).toBe(T * 1000);
    expect(parseTimestamp("2025-12-10 03:04:05.250Z").instant.ms).toBe(T * 1000 + 250);
    expect(parseTimestamp("2025-12-10T03:04:05.123456789Z").instant.ns).toBe(BigInt(T) * 1_000_000_000n + 123456789n);
    const d = parseTimestamp("2025-12-10");
    expect(d.instant.ms).toBe(Date.UTC(2025, 11, 10));
    expect(d.note).toMatch(/midnight UTC/);
    expect(parseTimestamp("2025-12-10T10:04:05").note).toMatch(/local time/);
    expect(() => parseTimestamp("2025-02-30T00:00:00Z")).toThrow(/not a real date/);
    expect(() => parseTimestamp("2025-13-01T00:00:00Z")).toThrow(/out-of-range/);
  });
  it("parses RFC 2822 and HTTP dates", () => {
    expect(parseTimestamp("Wed, 10 Dec 2025 03:04:05 GMT").instant.ms).toBe(T * 1000);
    const p = parseTimestamp("Wed, 10 Dec 2025 10:04:05 +0700");
    expect(p.instant.ms).toBe(T * 1000);
    expect(p.format).toBe("RFC 2822");
  });
});

describe("formatting", () => {
  const ms = T * 1000;
  it("formats in UTC and Phnom Penh", () => {
    expect(formatWall(ms, "UTC")).toBe("2025-12-10 03:04:05");
    expect(formatWall(ms, "Asia/Phnom_Penh")).toBe("2025-12-10 10:04:05");
    expect(formatWall(ms + 7, "UTC")).toBe("2025-12-10 03:04:05.007");
    expect(offsetMinutes(ms, "Asia/Phnom_Penh")).toBe(420);
    expect(offsetMinutes(ms, "America/New_York")).toBe(-300);
    expect(offsetMinutes(Date.UTC(2025, 6, 1), "America/New_York")).toBe(-240);
    expect(offsetMinutes(ms, "Asia/Kolkata")).toBe(330);
    expect(formatOffset(330)).toBe("+05:30");
    expect(formatOffset(-300, false)).toBe("-0500");
  });
  it("writes ISO 8601 and RFC 2822", () => {
    expect(isoInZone({ ns: BigInt(ms) * 1_000_000n, ms }, "UTC")).toBe("2025-12-10T03:04:05Z");
    expect(isoInZone({ ns: BigInt(ms) * 1_000_000n, ms }, "Asia/Phnom_Penh")).toBe("2025-12-10T10:04:05+07:00");
    expect(rfc2822(ms, "UTC")).toBe("Wed, 10 Dec 2025 03:04:05 +0000");
    expect(rfc2822(ms, "Asia/Phnom_Penh")).toBe("Wed, 10 Dec 2025 10:04:05 +0700");
    expect(wallTime(ms, "Asia/Phnom_Penh").weekday).toBe("Wednesday");
  });
  it("computes ISO week and day of year", () => {
    expect(isoWeek(2025, 12, 10)).toEqual({ week: 50, year: 2025 });
    expect(isoWeek(2021, 1, 1)).toEqual({ week: 53, year: 2020 });
    expect(isoWeek(2024, 12, 30)).toEqual({ week: 1, year: 2025 });
    expect(dayOfYear(2025, 12, 10)).toBe(344);
    expect(dayOfYear(2024, 12, 31)).toBe(366);
  });
  it("describes relative time", () => {
    const now = ms;
    expect(relativeTime(now - 3 * 36e5, now)).toBe("3 hours ago");
    expect(relativeTime(now + 2 * 864e5 + 5000, now)).toBe("in 2 days");
    expect(relativeTime(now - 45_000, now)).toBe("45 seconds ago");
    expect(relativeTime(now + 500, now)).toBe("just now");
    expect(relativeTime(now - 400 * 864e5, now)).toBe("1 year ago");
  });
});

describe("date to timestamp", () => {
  it("converts wall time in a zone to epoch", () => {
    const w = { y: 2025, mo: 12, d: 10, h: 10, mi: 4, s: 5 };
    expect(wallToEpoch(w, "Asia/Phnom_Penh")).toBe(T * 1000);
    expect(wallToEpoch({ ...w, h: 3 }, "UTC")).toBe(T * 1000);
    expect(wallToEpoch({ y: 2025, mo: 7, d: 1, h: 8, mi: 0, s: 0 }, "America/New_York")).toBe(Date.UTC(2025, 6, 1, 12));
    expect(wallToEpoch({ y: 2025, mo: 12, d: 10, h: 8, mi: 0, s: 0 }, "America/New_York")).toBe(Date.UTC(2025, 11, 10, 13));
  });
  it("round-trips the datetime-local format", () => {
    expect(toLocalInput(T * 1000, "Asia/Phnom_Penh")).toBe("2025-12-10T10:04:05");
    expect(parseLocalInput("2025-12-10T10:04")).toEqual({ y: 2025, mo: 12, d: 10, h: 10, mi: 4, s: 0, ms: 0 });
    expect(parseLocalInput("2025-12-10T10:04:05.5")!.ms).toBe(500);
    expect(parseLocalInput("nope")).toBeNull();
  });
});

describe("timestamp detect", () => {
  it("claims 10 and 13 digit timestamps in 2001..2100", () => {
    expect(detectTimestamp(`${T}`)).toEqual({ score: 0.8, note: "Unix time: 2025-12-10 03:04:05 UTC" });
    expect(detectTimestamp(`${T}000`)?.score).toBe(0.8);
    expect(detectTimestamp("0123456789")).toBeNull();
    expect(detectTimestamp("9999999999")).toBeNull();
    expect(detectTimestamp("12345")).toBeNull();
  });
  it("claims ISO date-times", () => {
    expect(detectTimestamp("2025-12-10T03:04:05Z")?.score).toBe(0.7);
    expect(detectTimestamp("2025-12-10")).toBeNull();
  });
});

describe("uuid", () => {
  it("v4 has version 4 and the RFC variant", () => {
    for (let i = 0; i < 50; i++) {
      const u = uuidV4();
      expect(u).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    }
  });
  it("v7 puts the 48-bit ms timestamp first and sets version and variant bits", () => {
    const ms = 0x0189_1234_5678;
    const u = uuidV7From(ms, 0xabc, new Uint8Array([0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]));
    expect(u).toBe("01891234-5678-7abc-bfff-ffffffffffff");
    const z = uuidV7From(ms, 0, new Uint8Array(8));
    expect(z).toBe("01891234-5678-7000-8000-000000000000");
    const info = inspectUuid(u)!;
    expect(info.version).toBe(7);
    expect(info.variant).toBe("RFC 9562");
    expect(info.timeMs).toBe(ms);
  });
  it("v7 generator is monotonic within one millisecond and across counter overflow", () => {
    let calls = 0;
    const gen = makeV7Generator(() => 1_700_000_000_000, (n) => { calls++; return new Uint8Array(n).fill(calls % 256); });
    const list = Array.from({ length: 5000 }, gen);
    const sorted = [...list].sort();
    expect(list).toEqual(sorted);
    expect(new Set(list).size).toBe(list.length);
    for (const u of list) expect(u).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab]/);
    expect(inspectUuid(list[list.length - 1])!.timeMs).toBeGreaterThan(1_700_000_000_000);
  });
  it("v7 sample decodes to its creation time", () => {
    const i = inspectUuid(SAMPLE_UUID_V7)!;
    expect(i.version).toBe(7);
    expect(i.timeMs).toBe(Date.UTC(2026, 11, 1, 2, 30));
  });
  it("inspects v1 and v6 timestamps, clock sequence and node", () => {
    // RFC 9562 appendix A test vectors
    const v1 = inspectUuid("C232AB00-9414-11EC-B3C8-9F6BDECED846")!;
    expect(v1.version).toBe(1);
    expect(new Date(v1.timeMs!).toISOString()).toBe("2022-02-22T19:22:22.000Z");
    expect(v1.clockSeq).toBe(0x33c8);
    expect(v1.node).toBe("9f:6b:de:ce:d8:46");
    const v6 = inspectUuid("1EC9414C-232A-6B00-B3C8-9F6BDECED846")!;
    expect(v6.version).toBe(6);
    expect(v6.timeMs).toBe(v1.timeMs);
    const v7 = inspectUuid("017F22E2-79B0-7CC3-98C4-DC0C0C07398F")!;
    expect(new Date(v7.timeMs!).toISOString()).toBe("2022-02-22T19:22:22.000Z");
  });
  it("recognises nil, max, other variants and versions", () => {
    expect(inspectUuid(NIL_UUID)!.special).toBe("nil");
    expect(inspectUuid(MAX_UUID)!.special).toBe("max");
    expect(inspectUuid("6ba7b810-9dad-11d1-80b4-00c04fd430c8")!.version).toBe(1);
    expect(inspectUuid("886313e1-3b8a-5372-9b90-0c9aee199e5d")!.versionName).toMatch(/SHA-1/);
    expect(inspectUuid("00000000-0000-4000-c000-000000000000")!.variant).toBe("Microsoft");
    expect(inspectUuid("00000000-0000-4000-0000-000000000000")!.variant).toBe("NCS");
    expect(inspectUuid("0000000000004000e000000000000000")!.variant).toBe("Future");
  });
  it("normalises pasted forms and explains invalid ones", () => {
    const c = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b";
    for (const t of [c, c.toUpperCase(), `{${c}}`, `"${c}"`, `urn:uuid:${c}`, c.replace(/-/g, "")]) expect(normalizeUuid(t)).toBe(c);
    expect(normalizeUuid("0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5")).toBeNull();
    expect(inspectUuid("nope")).toBeNull();
    expect(uuidProblem("0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5")).toBe("A UUID has 32 hex digits, this has 31.");
    expect(uuidProblem("0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5g")).toBe('"g" is not a hex digit.');
    expect(uuidProblem("0193a1b2c3d4-7e5f-8a9b-0c1d2e3f4a5b")).toMatch(/8-4-4-4-12/);
  });
  it("formats lists", () => {
    const u = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b";
    expect(formatUuid(u, { upper: true, hyphens: false, wrap: "braces" })).toBe("{0193A1B2C3D47E5F8A9B0C1D2E3F4A5B}");
    expect(formatUuid(u, { upper: false, hyphens: true, wrap: "single" })).toBe(`'${u}'`);
    expect(joinUuids([u, u], { upper: false, hyphens: true, wrap: "double" }, "lines")).toBe(`"${u}"\n"${u}"`);
    expect(JSON.parse(joinUuids([u, NIL_UUID], { upper: false, hyphens: true, wrap: "double" }, "json"))).toEqual([u, NIL_UUID]);
    expect(joinUuids([u, u], { upper: false, hyphens: true, wrap: "single" }, "csv")).toBe(`'${u}', '${u}'`);
  });
});
