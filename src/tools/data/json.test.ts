import { describe, expect, it } from "vitest";
import { escapeJson, expandNestedJson, JsonError, JsonNum, jsonStats, parseJson, prettyPath, pathOf, stringifyJson, unescapeJson } from "./json";
import { lineCol, offsetOf, lineAt } from "./text";

const err = (text: string): JsonError => {
  try { parseJson(text); } catch (e) { return e as JsonError; }
  throw new Error("expected a parse error for " + text);
};

describe("parseJson", () => {
  it("parses the same values as JSON.parse", () => {
    const samples = ['{"a":1,"b":[true,false,null],"c":{"d":"x\\ny"}}', "[]", "{}", '"\\u00e9\\ud83d\\ude00"', "-0.5e-3", '[1, 2.5, -3, 1E2]', '{"__proto__": 1}'];
    for (const s of samples) expect(JSON.stringify(parseJson(s).value)).toBe(JSON.stringify(JSON.parse(s)));
  });

  it("ignores a BOM", () => {
    expect(parseJson('\uFEFF{"a":1}').value).toEqual({ a: 1 });
  });

  it("keeps __proto__ as a normal key", () => {
    const v = parseJson('{"__proto__": {"x": 1}}').value as Record<string, unknown>;
    expect(Object.keys(v)).toEqual(["__proto__"]);
    expect(({} as Record<string, unknown>).x).toBeUndefined();
  });

  it("reports line and column of a trailing comma", () => {
    const e = err('{\n  "a": 1,\n  "b": 2,\n}');
    expect(e.message).toMatch(/Trailing comma/);
    expect([e.line, e.col]).toEqual([3, 9]);
  });

  it("explains common mistakes", () => {
    expect(err("{'a': 1}").message).toMatch(/double quotes/);
    expect(err("{a: 1}").message).toMatch(/Property names must be in double quotes/);
    expect(err('{"a": undefined}').message).toMatch(/undefined/);
    expect(err('{"a": True}').message).toMatch(/lowercase/);
    expect(err('{"a": 01}').message).toMatch(/leading zeros/);
    expect(err('{"a": 1 "b": 2}').message).toMatch(/Missing ','/);
    expect(err('[1 2]').message).toMatch(/Missing ','/);
    expect(err('{"a": "x\ny"}').message).toMatch(/Line break inside a string/);
    expect(err('{"a": "\\x"}').message).toMatch(/Invalid escape/);
    expect(err('// c\n{}').message).toMatch(/Comments/);
    expect(err('{"a":1}{"b":2}').message).toMatch(/More JSON follows/);
    expect(err('{"a": [1, 2}').message).toMatch(/Expected '\]'/);
    expect(err("").message).toMatch(/empty/);
  });

  it("points at the end for unclosed containers", () => {
    const e = err('{\n  "a": [1, 2');
    expect(e.message).toMatch(/array opened on line 2/);
    expect(e.line).toBe(2);
    expect(e.col).toBe(13);
  });

  it("points at an unterminated string's opening quote", () => {
    const e = err('{"a": "abc}');
    expect(e.message).toMatch(/Unterminated string/);
    expect(e.col).toBe(7);
  });

  it("finds duplicate keys", () => {
    const r = parseJson('{\n"a": 1,\n"a": 2\n}');
    expect(r.duplicates).toEqual([{ key: "a", line: 3 }]);
    expect(r.value).toEqual({ a: 2 });
  });

  it("counts integers that lose precision", () => {
    expect(parseJson('{"id": 12345678901234567890, "n": 1}').unsafeNumbers).toBe(1);
  });

  it("rejects very deep nesting without crashing", () => {
    expect(err("[".repeat(3000) + "]".repeat(3000)).message).toMatch(/nested too deeply/);
  });
});

describe("stringifyJson", () => {
  const v = parseJson('{"b": 12.50, "a": [1, {"z": 1e3, "y": 12345678901234567890}], "c": {}, "d": []}', { lossless: true }).value;

  it("keeps number text exactly in lossless mode", () => {
    const out = stringifyJson(v, { indent: "  " });
    expect(out).toContain('"b": 12.50');
    expect(out).toContain('"z": 1e3');
    expect(out).toContain("12345678901234567890");
    expect((v as Record<string, unknown>).b).toBeInstanceOf(JsonNum);
  });

  it("matches JSON.stringify for plain values", () => {
    const plain = { a: [1, "x", null, true, { b: [] }], c: {}, s: "é\n\"" };
    expect(stringifyJson(plain, { indent: "  " })).toBe(JSON.stringify(plain, null, 2));
    expect(stringifyJson(plain, { indent: "\t" })).toBe(JSON.stringify(plain, null, "\t"));
    expect(stringifyJson(plain)).toBe(JSON.stringify(plain));
  });

  it("sorts keys at every level", () => {
    expect(stringifyJson({ b: 1, a: { d: 1, c: 2 } }, { sortKeys: true })).toBe('{"a":{"c":2,"d":1},"b":1}');
  });

  it("can escape non-ASCII", () => {
    expect(stringifyJson({ name: "សុខ" }, { asciiOnly: true })).toBe('{"name":"\\u179f\\u17bb\\u1781"}');
  });
});

describe("escaped JSON", () => {
  it("unescapes a JSON string literal holding JSON", () => {
    expect(unescapeJson('"{\\"a\\":1,\\"b\\":[1,2]}"')).toEqual({ text: '{"a":1,"b":[1,2]}', levels: 1 });
  });
  it("unescapes the inside of a string literal (no outer quotes)", () => {
    expect(unescapeJson('{\\"a\\":\\"x\\"}')?.text).toBe('{"a":"x"}');
  });
  it("unescapes double-escaped JSON", () => {
    const twice = JSON.stringify(JSON.stringify(JSON.stringify({ a: 1 })));
    expect(unescapeJson(twice)).toEqual({ text: '{"a":1}', levels: 2 });
  });
  it("ignores normal JSON and plain strings", () => {
    expect(unescapeJson('{"a":1}')).toBeNull();
    expect(unescapeJson('"hello"')).toBeNull();
  });
  it("escape is the reverse of unescape", () => {
    const text = '{"a":"q\\"x"}';
    expect(unescapeJson(escapeJson(text))?.text).toBe(text);
  });
  it("expands JSON inside string values", () => {
    const r = expandNestedJson({ log: '{"user":{"id":7}}', n: "[1,2]", s: "{not json}" });
    expect(r.count).toBe(2);
    expect(r.value).toEqual({ log: { user: { id: 7 } }, n: [1, 2], s: "{not json}" });
  });
});

describe("stats and paths", () => {
  it("counts keys, depth and array items", () => {
    const s = jsonStats(JSON.parse('{"a":{"b":[1,2,{"c":3}]},"d":"x"}'));
    expect(s).toMatchObject({ keys: 4, depth: 4, arrayItems: 3, objects: 3, arrays: 1, strings: 1, numbers: 3 });
  });
  it("builds readable JSONPaths", () => {
    expect(pathOf(["data", "items", 0, "odd key"])).toBe('$.data.items[0]["odd key"]');
    expect(prettyPath("$['data']['items'][1]['id']")).toBe("$.data.items[1].id");
    expect(prettyPath("$")).toBe("$");
  });
});

describe("text positions", () => {
  const t = "ab\ncde\n\nf";
  it("converts offsets to line and column and back", () => {
    expect(lineCol(t, 4)).toEqual({ line: 2, col: 2 });
    expect(offsetOf(t, 2, 2)).toBe(4);
    expect(lineAt(t, 2)).toBe("cde");
    expect(lineAt(t, 4)).toBe("f");
  });
});

describe("performance", () => {
  it("parses and prints about 1 MB quickly", () => {
    const items = Array.from({ length: 6000 }, (_, i) => ({ id: i, ref: "INV-" + i, amount: 12.5 + i, tags: ["a", "b"], payer: { name: "Sok Dara", phone: "+85512345678" } }));
    const text = JSON.stringify({ items });
    expect(text.length).toBeGreaterThan(600_000);
    const t0 = performance.now();
    const v = parseJson(text, { lossless: true }).value;
    stringifyJson(v, { indent: "  " });
    expect(performance.now() - t0).toBeLessThan(1500);
  });
});
