import { describe, expect, it } from "vitest";
import { tools } from "./index";

const best = (text: string) =>
  tools.map((t) => ({ id: t.id, r: t.detect?.(text) ?? null })).filter((x) => x.r).sort((a, b) => b.r!.score - a.r!.score);

describe("detect", () => {
  it("each sample is claimed first by its own tool", () => {
    for (const t of tools) if (t.sample) expect(best(t.sample.text)[0]?.id, t.id).toBe(t.id);
  });

  it("JSON objects go to the formatter, with converter, JSONPath and types as secondary", () => {
    const m = best('{"a": [1, 2]}');
    expect(m.map((x) => [x.id, x.r!.score])).toEqual([["json-formatter", 0.9], ["json-converter", 0.35], ["jsonpath", 0.3], ["json-to-types", 0.25]]);
  });

  it("does not claim bare numbers, strings or booleans", () => {
    for (const s of ["1733820000", "true", '"hello"', "null", "12.5"]) expect(best(s), s).toEqual([]);
  });

  it("claims escaped JSON and broken JSON for the formatter", () => {
    expect(best('"{\\"a\\":1}"')[0]).toMatchObject({ id: "json-formatter", r: { score: 0.85 } });
    expect(best('{"a": 1,}')[0]).toMatchObject({ id: "json-formatter", r: { score: 0.5 } });
  });

  it("claims XML only when it is valid", () => {
    expect(best("<a><b>1</b></a>")[0]).toMatchObject({ id: "xml-formatter", r: { score: 0.9 } });
    expect(best("<a><b>1</a>").find((x) => x.id === "xml-formatter")).toBeUndefined();
    expect(best("< not xml >")).toEqual([]);
  });

  it("claims YAML and CSV for the converter", () => {
    expect(best("name: app\nversion: 2\n")[0]).toMatchObject({ id: "json-converter", r: { score: 0.6 } });
    expect(best("id,name\n1,A\n2,B\n")[0]).toMatchObject({ id: "json-converter", r: { score: 0.6 } });
  });

  it("leaves other things alone", () => {
    const others = [
      "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc",
      "-----BEGIN PUBLIC KEY-----\nMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA\n-----END PUBLIC KEY-----",
      "https://example.com/a?b=c",
      "hello world",
      "550e8400-e29b-41d4-a716-446655440000",
      "SGVsbG8gd29ybGQ=",
      "00020101021229180014abcd@devb0103ABC5204599953031165802KH5910Coffee Shop6010Phnom Penh6304ABCD",
    ];
    for (const s of others) expect(best(s), s).toEqual([]);
  });
});
