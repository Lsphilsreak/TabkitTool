import { describe, expect, it } from "vitest";
import { convert, ConvertError, DEFAULT_OPTIONS, findRows, flatten, guessFormat, looksLikeCsv, looksLikeYaml, nest, parseAs, serialize, typedValue, type Fmt } from "./convert";
import { CONVERT_SAMPLES } from "./JsonConverter";

const O = DEFAULT_OPTIONS;
const data = {
  transactions: [
    { id: "TXN-1", amount: 25.5, ok: true, payer: { name: "Sok Dara", phone: "+85512345678" }, tags: ["a", "b"] },
    { id: "TXN-2", amount: 40000, ok: false, payer: { name: "Chan Sophea", phone: "+85598765432" }, tags: ["c", "d"] },
  ],
};

describe("typedValue", () => {
  it("converts plain numbers and booleans only", () => {
    expect(typedValue("42")).toBe(42);
    expect(typedValue("-12.5")).toBe(-12.5);
    expect(typedValue("true")).toBe(true);
    expect(typedValue("0123")).toBe("0123");
    expect(typedValue("+855")).toBe("+855");
    expect(typedValue("12345678901234567890")).toBe("12345678901234567890");
    expect(typedValue("1e400")).toBe("1e400");
    expect(typedValue("")).toBe("");
    expect(typedValue("0")).toBe(0);
  });
});

describe("flatten and nest", () => {
  it("flattens nested objects and arrays to dot keys", () => {
    expect(flatten({ a: { b: 1, c: [2, { d: 3 }] }, e: [], f: {} })).toEqual({ "a.b": 1, "a.c.0": 2, "a.c.1.d": 3, e: "[]", f: "{}" });
  });
  it("nest reverses flatten", () => {
    const v = { id: 1, payer: { name: "A", phone: "1" }, items: [{ id: 1 }, { id: 2 }], e: [] };
    expect(nest(flatten(v))).toEqual(v);
  });
  it("skips empty dot cells and keeps conflicting keys flat", () => {
    expect(nest({ "a.b": "", c: 1 })).toEqual({ c: 1 });
    expect(nest({ a: 1, "a.b": 2 })).toEqual({ a: 1, "a.b": 2 });
  });
  it("finds the list of records inside a wrapper object", () => {
    expect(findRows({ status: "ok", data: { items: [{ a: 1 }, { a: 2 }] } })).toMatchObject({ at: "data.items" });
    expect(findRows([1, 2]).rows).toEqual([1, 2]);
    expect(findRows({ a: 1 })).toEqual({ rows: [{ a: 1 }], at: "" });
    expect(() => findRows(5)).toThrow(/list of records/);
  });
});

describe("round trips", () => {
  const json = JSON.stringify(data);
  for (const to of ["yaml", "xml", "csv"] as Fmt[]) {
    it(`JSON → ${to.toUpperCase()} → JSON keeps the data`, () => {
      const there = convert(json, "json", to, O).text;
      const back = JSON.parse(convert(there, to, "json", O).text);
      if (to === "csv") expect(back).toEqual(data.transactions);
      else if (to === "xml") expect(back).toEqual({ root: data }); // a top-level list needs a root element
      else expect(back).toEqual(data);
    });
  }

  it("YAML sample converts to JSON", () => {
    const v = JSON.parse(convert(CONVERT_SAMPLES.yaml, "yaml", "json", O).text);
    expect(v.server.port).toBe(8080);
    expect(v.khqr.currencies).toEqual(["USD", "KHR"]);
  });

  it("every sample converts to every format", () => {
    const fmts: Fmt[] = ["json", "yaml", "xml", "csv"];
    for (const from of fmts) for (const to of fmts) {
      if (to === "csv" && from === "yaml") continue; // a config file has no list of records
      expect(() => convert(CONVERT_SAMPLES[from], from, to, O), `${from} → ${to}`).not.toThrow();
    }
  });
});

describe("CSV", () => {
  it("writes nested JSON as dot columns", () => {
    const csv = convert(JSON.stringify(data), "json", "csv", O).text;
    expect(csv.split("\n")[0]).toBe("id,amount,ok,payer.name,payer.phone,tags.0,tags.1");
    expect(csv.split("\n")[1]).toBe("TXN-1,25.5,true,Sok Dara,+85512345678,a,b");
  });
  it("reads semicolon CSV and keeps leading zeros", () => {
    const v = parseAs("acc;amount;note\n000123;10.5;\"a;b\"\n000456;7;x", "csv", O).value;
    expect(v).toEqual([{ acc: "000123", amount: 10.5, note: "a;b" }, { acc: "000456", amount: 7, note: "x" }]);
  });
  it("uses the union of keys as the header", () => {
    const csv = convert('[{"a":1},{"b":2}]', "json", "csv", O).text;
    expect(csv).toBe("a,b\n1,\n,2");
  });
  it("quotes values with commas and quotes", () => {
    expect(convert('[{"a":"x,y","b":"q\\"z"}]', "json", "csv", O).text).toBe('a,b\n"x,y","q""z"');
  });
  it("explains when JSON cannot become CSV", () => {
    expect(() => convert("42", "json", "csv", O)).toThrow(/list of records/);
    expect(() => convert("[]", "json", "csv", O)).toThrow(/empty/);
  });
  it("reports rows with the wrong number of fields", () => {
    const r = convert("a,b\n1,2\n3,4,5", "csv", "json", O);
    expect(r.notes.join(" ")).toMatch(/Row 2/);
  });
  it("writes tab-separated output", () => {
    expect(convert('[{"a":1,"b":2}]', "json", "csv", { ...O, delimiter: "\t" }).text).toBe("a\tb\n1\t2");
  });
});

describe("XML", () => {
  it("keeps attributes with the @_ prefix", () => {
    const v = parseAs('<a id="7"><b x="1">t</b></a>', "xml", O).value;
    expect(v).toEqual({ a: { "@_id": 7, b: { "@_x": 1, "#text": "t" } } });
    expect(convert(JSON.stringify(v), "json", "xml", { ...O, xmlDeclaration: false }).text).toBe('<a id="7">\n  <b x="1">t</b>\n</a>');
  });
  it("wraps several top-level keys and lists in a root element", () => {
    expect(serialize({ a: 1, b: 2 }, "xml", { ...O, xmlDeclaration: false }).text).toBe("<root>\n  <a>1</a>\n  <b>2</b>\n</root>");
    expect(serialize([1, 2], "xml", { ...O, xmlDeclaration: false, xmlRoot: "list" }).text).toBe("<list>\n  <item>1</item>\n  <item>2</item>\n</list>");
  });
  it("renames keys that are not valid XML names", () => {
    const r = serialize({ r: { "first name": "A", "1x": "B" } }, "xml", { ...O, xmlDeclaration: false });
    expect(r.text).toContain("<first_name>A</first_name>");
    expect(r.text).toContain("<_1x>B</_1x>");
    expect(r.notes.join(" ")).toMatch(/Renamed 2 keys/);
  });
  it("reports XML errors with a line and column", () => {
    try { parseAs("<a>\n  <b></c>\n</a>", "xml", O); throw new Error("no error"); } catch (e) {
      expect(e).toBeInstanceOf(ConvertError);
      expect((e as ConvertError).line).toBe(2);
    }
  });
});

describe("YAML", () => {
  it("reports errors with a line and column", () => {
    try { parseAs("a: 1\nb: [1, 2\nc: 3", "yaml", O); throw new Error("no error"); } catch (e) {
      expect(e).toBeInstanceOf(ConvertError);
      expect((e as ConvertError).line).toBeGreaterThan(1);
    }
  });
  it("combines several documents into a list", () => {
    const r = parseAs("a: 1\n---\nb: 2\n", "yaml", O);
    expect(r.value).toEqual([{ a: 1 }, { b: 2 }]);
    expect(r.notes[0]).toMatch(/2 documents/);
  });
  it("quotes strings that would change type", () => {
    expect(serialize({ code: "0123", flag: "true" }, "yaml", O).text).toBe('code: "0123"\nflag: "true"\n');
  });
});

describe("format detection", () => {
  it("recognises YAML", () => {
    expect(looksLikeYaml(CONVERT_SAMPLES.yaml)).toBe(true);
    expect(looksLikeYaml("name: app\nversion: 2")).toBe(true);
    expect(looksLikeYaml('{"a": 1}')).toBe(false);
    expect(looksLikeYaml("Hello there: this is a sentence.")).toBe(false);
    expect(looksLikeYaml("GET /api HTTP/1.1\nHost: x\nAccept: y")).toBe(false);
    expect(looksLikeYaml("-----BEGIN PUBLIC KEY-----\nMIIB\n-----END PUBLIC KEY-----")).toBe(false);
  });
  it("recognises CSV", () => {
    expect(looksLikeCsv(CONVERT_SAMPLES.csv)).toMatchObject({ delimiter: ",", columns: 6, rows: 3 });
    expect(looksLikeCsv("a;b\n1;2\n3;4")).toMatchObject({ delimiter: ";" });
    expect(looksLikeCsv("a,b\n1,2")).toBe(false);
    expect(looksLikeCsv("a,b\n1,2,3\n4,5")).toBe(false);
  });
  it("guesses each sample's format", () => {
    for (const f of ["json", "yaml", "xml", "csv"] as Fmt[]) expect(guessFormat(CONVERT_SAMPLES[f])).toBe(f);
  });
});
