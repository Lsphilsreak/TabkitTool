import { describe, expect, it } from "vitest";
import { checkQuery, runQuery, suggestQueries } from "./jsonpath";
import { JSONPATH_SAMPLE } from "./JsonPathTool";

const doc = JSON.parse(JSONPATH_SAMPLE);

describe("runQuery", () => {
  it("returns values and readable paths", () => {
    const r = runQuery(doc, "$.data.items[*].id");
    expect(r.values).toEqual([1, 2, 3, 4]);
    expect(r.paths[0]).toBe("$.data.items[0].id");
  });
  it("finds values at any depth", () => {
    expect(runQuery(doc, "$..amount").values).toEqual([4.5, 18000, 12.75, 32]);
  });
  it("filters items", () => {
    expect(runQuery(doc, "$.data.items[?(@.amount > 10 && @.currency == 'USD')].reference").values).toEqual(["INV-1003", "INV-1004"]);
  });
  it("supports slices and the last item", () => {
    expect(runQuery(doc, "$.data.items[-1:].id").values).toEqual([4]);
    expect(runQuery(doc, "$.data.items[0:2].id").values).toEqual([1, 2]);
  });
  it("returns an empty list when nothing matches", () => {
    expect(runQuery(doc, "$.nope").values).toEqual([]);
  });
  it("does not run code from filters", () => {
    expect(() => runQuery(doc, "$.data.items[?(globalThis.process.exit())]")).toThrow();
  });
});

describe("checkQuery", () => {
  it("catches unbalanced brackets and quotes", () => {
    expect(checkQuery("$.data[")).toMatch(/Missing '\]'/);
    expect(checkQuery("$.data['x]")).toMatch(/quote/);
    expect(checkQuery("$.a)")).toMatch(/Unexpected/);
    expect(checkQuery("data")).toMatch(/starts with \$/);
    expect(checkQuery("$.data.")).toMatch(/ends with/);
    expect(checkQuery("$..amount")).toBeNull();
  });
});

describe("suggestQueries", () => {
  it("suggests queries that match something in the document", () => {
    const qs = suggestQueries(doc);
    expect(qs[0]).toBe("$.data.items[*]");
    expect(qs).toContain("$.data.items[*].id");
    for (const q of qs) expect(runQuery(doc, q).values.length, q).toBeGreaterThan(0);
  });
  it("falls back to simple queries", () => {
    expect(suggestQueries({ a: 1 })).toEqual(["$.a", "$..*"]);
  });
});
