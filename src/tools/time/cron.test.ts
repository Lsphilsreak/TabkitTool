import { describe, expect, it } from "vitest";
import { describeCron, detectCron, nextRuns, parseCron } from "./cron";

const d = (e: string) => describeCron(parseCron(e));

describe("parseCron", () => {
  it("parses lists, ranges, steps and names", () => {
    const c = parseCron("*/15 9-17 1,15 JAN-MAR mon-fri");
    expect(c.minute.values).toEqual([0, 15, 30, 45]);
    expect(c.hour.values).toEqual([9, 10, 11, 12, 13, 14, 15, 16, 17]);
    expect(c.dom.values).toEqual([1, 15]);
    expect(c.month.values).toEqual([1, 2, 3]);
    expect(c.dow.values).toEqual([1, 2, 3, 4, 5]);
  });
  it("treats 7 as Sunday, supports a/n and seconds", () => {
    expect(parseCron("0 0 * * 7").dow.values).toEqual([0]);
    expect(parseCron("5/20 * * * *").minute.values).toEqual([5, 25, 45]);
    expect(parseCron("*/30 * * * * *").seconds!.values).toEqual([0, 30]);
  });
  it("expands macros", () => {
    expect(parseCron("@daily").expanded).toBe("0 0 * * *");
    expect(parseCron("@weekly").macro).toBe("@weekly");
  });
  it("gives clear errors", () => {
    expect(() => parseCron("* * *")).toThrow(/5 fields/);
    expect(() => parseCron("60 * * * *")).toThrow(/Minute field: Minute 60 is out of range/);
    expect(() => parseCron("0 0 L * *")).toThrow(/Quartz-only/);
    expect(() => parseCron("0 0 ? * 1#2")).toThrow(/Quartz-only/);
    expect(() => parseCron("0 0 5-1 * *")).toThrow(/backwards/);
    expect(() => parseCron("@reboot")).toThrow(/no schedule/);
    expect(() => parseCron("0 0 1 1 * 2027 x")).toThrow(/Quartz/);
  });
});

describe("describeCron", () => {
  it("reads common schedules", () => {
    expect(d("* * * * *")).toBe("Every minute.");
    expect(d("*/5 * * * *")).toBe("Every 5 minutes.");
    expect(d("30 9 * * *")).toBe("At 09:30.");
    expect(d("0 9 * * 1-5")).toBe("At 09:00, on Monday through Friday.");
    expect(d("0 9,12,18 * * *")).toBe("At 09:00, 12:00 and 18:00.");
    expect(d("*/15 9-17 * * 1-5")).toBe("Every 15 minutes, between 09:00 and 17:59, on Monday through Friday.");
    expect(d("0 0 1 * *")).toBe("At 00:00, on day 1 of the month.");
    expect(d("0 0 1,15 * *")).toBe("At 00:00, on days 1 and 15 of the month.");
    expect(d("0 0 1 1 *")).toBe("At 00:00, on day 1 of the month, in January.");
    expect(d("0 */2 * * *")).toBe("At minute 0 past every 2nd hour.");
    expect(d("15 * * * *")).toBe("At minute 15 of every hour.");
    expect(d("0 8 1 * 1")).toBe("At 08:00, on day 1 of the month or on Monday.");
    expect(d("0 0 1 */3 *")).toBe("At 00:00, on day 1 of the month, every 3 months.");
    expect(d("0 0 * * 1,3,5")).toBe("At 00:00, on Monday, Wednesday and Friday.");
    expect(d("*/10 * * * * *")).toBe("Every 10 seconds.");
    expect(d("0 30 9 * * *")).toBe("At 09:30.");
  });
});

describe("nextRuns", () => {
  // 2026-12-15 10:07:00 in Phnom Penh (UTC+7) = 03:07 UTC
  const from = Date.UTC(2026, 11, 15, 3, 7, 0);
  const iso = (t: number) => new Date(t).toISOString();
  it("finds the next times in Phnom Penh", () => {
    const runs = nextRuns(parseCron("*/15 * * * *"), from, 3, "Asia/Phnom_Penh");
    expect(runs.map(iso)).toEqual(["2026-12-15T03:15:00.000Z", "2026-12-15T03:30:00.000Z", "2026-12-15T03:45:00.000Z"]);
    const nine = nextRuns(parseCron("0 9 * * 1-5"), from, 2, "Asia/Phnom_Penh");
    expect(nine.map(iso)).toEqual(["2026-12-16T02:00:00.000Z", "2026-12-17T02:00:00.000Z"]); // Wed, Thu 09:00 +07
  });
  it("skips weekends and handles the OR rule for day fields", () => {
    // Friday 2026-12-18 09:00 then Monday 2026-12-21
    const runs = nextRuns(parseCron("0 9 * * 5,1"), Date.UTC(2026, 11, 18, 0, 0), 2, "UTC");
    expect(runs.map(iso)).toEqual(["2026-12-18T09:00:00.000Z", "2026-12-21T09:00:00.000Z"]);
    const or = nextRuns(parseCron("0 0 1 * 1"), Date.UTC(2026, 11, 15), 3, "UTC");
    expect(or.map(iso)).toEqual(["2026-12-21T00:00:00.000Z", "2026-12-28T00:00:00.000Z", "2027-01-01T00:00:00.000Z"]);
  });
  it("handles leap days and seconds", () => {
    expect(nextRuns(parseCron("0 0 29 2 *"), Date.UTC(2026, 0, 1), 1, "UTC").map(iso)).toEqual(["2028-02-29T00:00:00.000Z"]);
    expect(nextRuns(parseCron("*/20 * * * * *"), Date.UTC(2026, 0, 1, 0, 0, 5), 2, "UTC").map(iso)).toEqual(["2026-01-01T00:00:20.000Z", "2026-01-01T00:00:40.000Z"]);
  });
});

describe("detectCron", () => {
  it("claims cron-looking text only", () => {
    expect(detectCron("*/5 * * * *")?.score).toBeGreaterThan(0.8);
    expect(detectCron("@hourly")?.score).toBeGreaterThan(0.8);
    expect(detectCron("1 2 3 4 5")).toBeNull();
    expect(detectCron("hello world this is text")).toBeNull();
    expect(detectCron("* * * * * * *")).toBeNull();
  });
});
