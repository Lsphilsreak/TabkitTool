/**
 * JSON parsing and printing for the data tools.
 * - parseJson: strict JSON with friendly error messages and exact line/column.
 * - Lossless mode keeps number text that JavaScript would change (12.50, 1e3, 19-digit IDs)
 *   as a JsonNum, so formatting never alters a value.
 * Pure functions, safe in Node tests.
 */
import { describeChar, lineCol, stripBom, type PosError } from "./text";

/** A number whose original text must be kept as is (12.50, 1E3, 9007199254740993). */
export class JsonNum {
  readonly raw: string;
  constructor(raw: string) { this.raw = raw; }
  toJSON(): number { return Number(this.raw); }
}

export type JsonValue = null | boolean | number | string | JsonNum | JsonValue[] | { [k: string]: JsonValue };

export class JsonError extends Error implements PosError {
  line: number;
  col: number;
  offset: number;
  constructor(message: string, text: string, offset: number) {
    super(message);
    this.offset = offset;
    const p = lineCol(text, offset);
    this.line = p.line;
    this.col = p.col;
  }
}

export interface ParseOptions {
  /** Keep number text that would change when printed (default false: plain numbers). */
  lossless?: boolean;
}

export interface ParseResult {
  value: JsonValue;
  /** Keys that appear twice in the same object (the last value wins, as in JSON.parse). */
  duplicates: { key: string; line: number }[];
  /** Integers too big for a JavaScript number (they lose digits without lossless mode). */
  unsafeNumbers: number;
}

const WS = new Set([0x20, 0x09, 0x0a, 0x0d]);

function setKey(obj: Record<string, JsonValue>, key: string, v: JsonValue) {
  if (key === "__proto__") Object.defineProperty(obj, key, { value: v, enumerable: true, writable: true, configurable: true });
  else obj[key] = v;
}

/** Strict JSON parser with precise, friendly error messages. Throws JsonError. A leading BOM is ignored. */
export function parseJson(input: string, opts: ParseOptions = {}): ParseResult {
  const text = input;
  const lossless = !!opts.lossless;
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  const n = text.length;
  const duplicates: ParseResult["duplicates"] = [];
  let unsafeNumbers = 0;
  let depth = 0;

  const fail = (msg: string, at = i): never => { throw new JsonError(msg, text, at); };

  const skip = () => {
    for (;;) {
      while (i < n && WS.has(text.charCodeAt(i))) i++;
      if (text[i] === "/" && (text[i + 1] === "/" || text[i + 1] === "*")) fail("Comments are not allowed in JSON.");
      return;
    }
  };

  const word = (at: number) => {
    const m = /^[A-Za-z_$][\w$]*/.exec(text.slice(at, at + 40));
    return m ? m[0] : "";
  };

  const unexpected = (context: string): never => {
    const ch = text[i];
    if (i >= n) fail(`Unexpected end of input ${context}.`);
    if (ch === "'") fail("Strings must use double quotes, not single quotes.");
    if (ch === "“" || ch === "”") fail("Curly quotes are not valid in JSON. Use straight double quotes (\").");
    const w = word(i);
    if (w === "undefined") fail("undefined is not valid JSON. Use null.");
    if (w === "NaN" || w === "Infinity") fail(`${w} is not valid JSON. Use null or a string.`);
    if (w === "True" || w === "False" || w === "None" || w === "TRUE" || w === "FALSE" || w === "NULL" || w === "Null")
      fail(`Unexpected '${w}'. JSON uses lowercase true, false and null.`);
    if (w) fail(`Unexpected word '${w}' ${context}. Text values must be in double quotes.`);
    return fail(`Unexpected ${describeChar(ch)} ${context}.`);
  };

  const parseString = (): string => {
    const start = i;
    i++; // opening quote
    let out = "";
    let chunk = i;
    for (;;) {
      if (i >= n) fail("Unterminated string: the closing double quote is missing.", start);
      const c = text.charCodeAt(i);
      if (c === 0x22) { out += text.slice(chunk, i); i++; return out; }
      if (c === 0x5c) {
        out += text.slice(chunk, i);
        const e = text[i + 1];
        switch (e) {
          case '"': out += '"'; break;
          case "\\": out += "\\"; break;
          case "/": out += "/"; break;
          case "b": out += "\b"; break;
          case "f": out += "\f"; break;
          case "n": out += "\n"; break;
          case "r": out += "\r"; break;
          case "t": out += "\t"; break;
          case "u": {
            const h = text.slice(i + 2, i + 6);
            if (!/^[0-9a-fA-F]{4}$/.test(h)) fail("Invalid \\u escape: it needs exactly 4 hex digits.");
            out += String.fromCharCode(parseInt(h, 16));
            i += 4;
            break;
          }
          default:
            if (e === undefined) fail("Unterminated string: the closing double quote is missing.", start);
            fail(`Invalid escape '\\${e === "\n" ? "n" : e}' in string. Valid escapes are \\" \\\\ \\/ \\b \\f \\n \\r \\t \\uXXXX.`);
        }
        i += 2;
        chunk = i;
        continue;
      }
      if (c < 0x20) {
        if (c === 0x0a || c === 0x0d) fail("Line break inside a string. Use \\n, or close the string with a double quote.");
        if (c === 0x09) fail("Tab character inside a string. Use \\t.");
        fail(`${describeChar(text[i])} inside a string must be escaped.`);
      }
      i++;
    }
  };

  const parseNumber = (): number | JsonNum => {
    const start = i;
    if (text[i] === "-") i++;
    if (text[i] === "0") {
      i++;
      if (text[i] >= "0" && text[i] <= "9") fail("Numbers cannot have leading zeros. Put the value in quotes if the zeros matter.", start);
    } else if (text[i] >= "1" && text[i] <= "9") {
      while (text[i] >= "0" && text[i] <= "9") i++;
    } else {
      fail("Invalid number: a digit must follow the minus sign.");
    }
    if (text[i] === ".") {
      i++;
      if (!(text[i] >= "0" && text[i] <= "9")) fail("Invalid number: a digit must follow the decimal point.");
      while (text[i] >= "0" && text[i] <= "9") i++;
    }
    if (text[i] === "e" || text[i] === "E") {
      i++;
      if (text[i] === "+" || text[i] === "-") i++;
      if (!(text[i] >= "0" && text[i] <= "9")) fail("Invalid number: the exponent needs digits.");
      while (text[i] >= "0" && text[i] <= "9") i++;
    }
    const raw = text.slice(start, i);
    const num = Number(raw);
    const isInt = !/[.eE]/.test(raw);
    if (isInt && !Number.isSafeInteger(num)) unsafeNumbers++;
    if (lossless && String(num) !== raw) return new JsonNum(raw);
    return num;
  };

  const parseValue = (context: string): JsonValue => {
    skip();
    const c = text[i];
    if (c === "{") return parseObject();
    if (c === "[") return parseArray();
    if (c === '"') return parseString();
    if (c === "-" || (c >= "0" && c <= "9")) return parseNumber();
    if (c === "." || c === "+") fail("Invalid number: JSON numbers start with a digit or a minus sign.");
    if (text.startsWith("true", i) && !/[\w$]/.test(text[i + 4] ?? "")) { i += 4; return true; }
    if (text.startsWith("false", i) && !/[\w$]/.test(text[i + 5] ?? "")) { i += 5; return false; }
    if (text.startsWith("null", i) && !/[\w$]/.test(text[i + 4] ?? "")) { i += 4; return null; }
    return unexpected(context);
  };

  const enter = () => { if (++depth > 1000) fail("The JSON is nested too deeply (more than 1,000 levels)."); };

  const parseObject = (): JsonValue => {
    const open = i;
    enter();
    i++;
    const obj: Record<string, JsonValue> = {};
    const seen = new Set<string>();
    skip();
    if (text[i] === "}") { i++; depth--; return obj; }
    for (;;) {
      skip();
      if (text[i] !== '"') {
        if (i >= n) fail(`Unexpected end of input: the object opened on line ${lineCol(text, open).line} is not closed with '}'.`);
        if (text[i] === "'") fail("Property names must use double quotes, not single quotes.");
        if (/[A-Za-z_$]/.test(text[i])) fail(`Property names must be in double quotes: "${word(i)}".`);
        unexpected("where a property name was expected");
      }
      const keyAt = i;
      const key = parseString();
      if (seen.has(key)) duplicates.push({ key, line: lineCol(text, keyAt).line });
      else seen.add(key);
      skip();
      if (text[i] !== ":") {
        if (text[i] === "=") fail("Use ':' between a property name and its value, not '='.");
        unexpected(`after the property name "${key.length > 30 ? key.slice(0, 30) + "…" : key}": expected ':'`);
      }
      i++;
      setKey(obj, key, parseValue(`as the value of "${key.length > 30 ? key.slice(0, 30) + "…" : key}"`));
      skip();
      if (text[i] === ",") {
        const comma = i;
        i++;
        skip();
        if (text[i] === "}") fail("Trailing comma: remove the ',' before '}'.", comma);
        continue;
      }
      if (text[i] === "}") { i++; depth--; return obj; }
      if (i >= n) fail(`Unexpected end of input: the object opened on line ${lineCol(text, open).line} is not closed with '}'.`);
      if (text[i] === '"') fail("Missing ',' between two properties.");
      if (text[i] === "]") fail(`Expected '}' to close the object opened on line ${lineCol(text, open).line}, found ']'.`);
      unexpected("after a property value: expected ',' or '}'");
    }
  };

  const parseArray = (): JsonValue => {
    const open = i;
    enter();
    i++;
    const arr: JsonValue[] = [];
    skip();
    if (text[i] === "]") { i++; depth--; return arr; }
    for (;;) {
      skip();
      if (text[i] === ",") fail("Empty array item: there is an extra ','.");
      if (text[i] === "]" ) fail("Trailing comma: remove the ',' before ']'.");
      arr.push(parseValue("as an array item"));
      skip();
      if (text[i] === ",") {
        const comma = i;
        i++;
        skip();
        if (text[i] === "]") fail("Trailing comma: remove the ',' before ']'.", comma);
        continue;
      }
      if (text[i] === "]") { i++; depth--; return arr; }
      if (i >= n) fail(`Unexpected end of input: the array opened on line ${lineCol(text, open).line} is not closed with ']'.`);
      if (text[i] === "}") fail(`Expected ']' to close the array opened on line ${lineCol(text, open).line}, found '}'.`);
      if (text[i] === ":") fail("Unexpected ':' in an array. Did you mean to use an object { }?");
      if (/["{[\d\-tfn]/.test(text[i])) fail("Missing ',' between two array items.");
      unexpected("after an array item: expected ',' or ']'");
    }
  };

  skip();
  if (i >= n) fail("The input is empty.");
  let value: JsonValue;
  try {
    value = parseValue("at the start");
  } catch (e) {
    if (e instanceof RangeError) fail("The JSON is nested too deeply to process.", 0);
    throw e;
  }
  skip();
  if (i < n) {
    const rest = text.slice(i).trimStart();
    if (rest[0] === "{" || rest[0] === "[") fail("More JSON follows after the end of the first value. Wrap several values in [ ] and separate them with commas.");
    if (text[i] === ",") fail("Unexpected ',' after the end of the JSON value.");
    unexpected("after the end of the JSON value");
  }
  return { value, duplicates, unsafeNumbers };
}

/** Parse, returning plain JS values. Uses the fast native parser and falls back to ours only for the error. */
export function parseJsonFast(input: string): JsonValue {
  const text = stripBom(input);
  try {
    return JSON.parse(text) as JsonValue;
  } catch {
    return parseJson(text).value; // throws a JsonError with a position
  }
}

/* ---------- printing ---------- */

export interface StringifyOptions {
  /** "" or null = minified. */
  indent?: string | null;
  sortKeys?: boolean;
  /** Escape every non-ASCII character as \uXXXX. */
  asciiOnly?: boolean;
}

const quote = (s: string, ascii: boolean) => {
  const q = JSON.stringify(s);
  return ascii ? q.replace(/[\u007f-￿]/g, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0")) : q;
};

export function isPlainObject(v: unknown): v is Record<string, JsonValue> {
  return typeof v === "object" && v !== null && !Array.isArray(v) && !(v instanceof JsonNum);
}

/** Like JSON.stringify(value, null, indent), with sorted keys and lossless numbers. */
export function stringifyJson(value: JsonValue, opts: StringifyOptions = {}): string {
  const indent = opts.indent || "";
  const sort = !!opts.sortKeys;
  const ascii = !!opts.asciiOnly;
  const parts: string[] = [];
  const nl = indent ? "\n" : "";
  const colon = indent ? ": " : ":";

  const walk = (v: JsonValue, pad: string) => {
    if (v === null) { parts.push("null"); return; }
    if (v instanceof JsonNum) { parts.push(v.raw); return; }
    switch (typeof v) {
      case "string": parts.push(quote(v, ascii)); return;
      case "number": parts.push(Number.isFinite(v) ? String(v) : "null"); return;
      case "boolean": parts.push(v ? "true" : "false"); return;
    }
    const inner = pad + indent;
    if (Array.isArray(v)) {
      if (!v.length) { parts.push("[]"); return; }
      parts.push("[" + nl);
      for (let k = 0; k < v.length; k++) {
        parts.push(inner);
        walk(v[k] === undefined ? null : v[k], inner);
        parts.push(k < v.length - 1 ? "," + nl : nl);
      }
      parts.push(pad + "]");
      return;
    }
    const obj = v as Record<string, JsonValue>;
    let keys = Object.keys(obj).filter((k) => obj[k] !== undefined);
    if (!keys.length) { parts.push("{}"); return; }
    if (sort) keys = keys.slice().sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    parts.push("{" + nl);
    for (let k = 0; k < keys.length; k++) {
      parts.push(inner + quote(keys[k], ascii) + colon);
      walk(obj[keys[k]], inner);
      parts.push(k < keys.length - 1 ? "," + nl : nl);
    }
    parts.push(pad + "}");
  };
  walk(value, "");
  return parts.join("");
}

/** Convert JsonNum leaves to plain numbers (for libraries that expect plain JSON values). */
export function toPlain(v: JsonValue): unknown {
  if (v instanceof JsonNum) return Number(v.raw);
  if (Array.isArray(v)) return v.map(toPlain);
  if (isPlainObject(v)) {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(v)) setKey(out as Record<string, JsonValue>, k, toPlain(v[k]) as JsonValue);
    return out;
  }
  return v;
}

/* ---------- stats ---------- */

export interface JsonStats {
  keys: number;
  depth: number;
  arrayItems: number;
  objects: number;
  arrays: number;
  strings: number;
  numbers: number;
}

export function jsonStats(value: JsonValue): JsonStats {
  const s: JsonStats = { keys: 0, depth: 0, arrayItems: 0, objects: 0, arrays: 0, strings: 0, numbers: 0 };
  const stack: [JsonValue, number][] = [[value, 0]];
  while (stack.length) {
    const [v, d] = stack.pop()!;
    if (v instanceof JsonNum || typeof v === "number") { s.numbers++; continue; }
    if (typeof v === "string") { s.strings++; continue; }
    if (v === null || typeof v !== "object") continue;
    if (d + 1 > s.depth) s.depth = d + 1;
    if (Array.isArray(v)) {
      s.arrays++;
      s.arrayItems += v.length;
      for (const x of v) stack.push([x, d + 1]);
    } else {
      s.objects++;
      const ks = Object.keys(v);
      s.keys += ks.length;
      for (const k of ks) stack.push([v[k], d + 1]);
    }
  }
  return s;
}

/* ---------- escaped JSON ---------- */

const looksJsonish = (s: string) => /^\s*[[{]/.test(s) && /[\]}]\s*$/.test(s);

/**
 * If the text is escaped JSON (a JSON string literal holding JSON, or the inside of one such as
 * {\"a\":1}), returns the inner JSON text and how many escape levels were removed. Otherwise null.
 */
export function unescapeJson(input: string): { text: string; levels: number } | null {
  let t = stripBom(input).trim();
  let levels = 0;
  for (let round = 0; round < 4; round++) {
    let inner: string | null = null;
    if (t.startsWith('"') && t.endsWith('"') && t.length >= 2) {
      try { const v = JSON.parse(t); if (typeof v === "string") inner = v; } catch { /* not a string literal */ }
    } else if (/^[[{]\s*\\"/.test(t) || /^\[\s*\{\s*\\"/.test(t)) {
      try { inner = JSON.parse('"' + t + '"') as string; } catch { /* not escaped */ }
    }
    if (inner === null) break;
    t = inner.trim();
    levels++;
    if (!t.startsWith('"') && !/^[[{]\s*\\"/.test(t)) break;
  }
  if (!levels || !looksJsonish(t)) return null;
  try { JSON.parse(t); } catch { return null; }
  return { text: t, levels };
}

/** Turn JSON text into a JSON string literal (for embedding in code, logs or another JSON). */
export const escapeJson = (jsonText: string): string => JSON.stringify(jsonText);

/** Replace string values that hold a JSON object or array with the parsed value. Returns the new value and how many were expanded. */
export function expandNestedJson(value: JsonValue, opts: ParseOptions = {}): { value: JsonValue; count: number } {
  let count = 0;
  const walk = (v: JsonValue, depth: number): JsonValue => {
    if (typeof v === "string") {
      if (depth < 20 && v.length >= 2 && looksJsonish(v)) {
        try { const p = parseJson(v, opts).value; count++; return walk(p, depth + 1); } catch { return v; }
      }
      return v;
    }
    if (Array.isArray(v)) return v.map((x) => walk(x, depth + 1));
    if (isPlainObject(v)) {
      const out: Record<string, JsonValue> = {};
      for (const k of Object.keys(v)) setKey(out, k, walk(v[k], depth + 1));
      return out;
    }
    return v;
  };
  return { value: walk(value, 0), count };
}

/* ---------- paths ---------- */

const IDENT = /^[A-Za-z_$][\w$]*$/;
/** JSONPath for a list of keys: $.data.items[0]["odd key"] */
export function pathOf(parts: (string | number)[]): string {
  return "$" + parts.map((p) => (typeof p === "number" ? `[${p}]` : IDENT.test(p) ? "." + p : `[${JSON.stringify(p)}]`)).join("");
}

/** Converts jsonpath-plus paths like $['data']['items'][0] to $.data.items[0]. */
export function prettyPath(p: string): string {
  const parts: (string | number)[] = [];
  const re = /\[(?:'((?:[^'\\]|\\.)*)'|(\d+))\]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(p))) parts.push(m[2] !== undefined ? Number(m[2]) : m[1].replace(/\\(.)/g, "$1"));
  return parts.length || p === "$" ? pathOf(parts) : p;
}

/* ---------- detection ---------- */

/** Fast check: does the text parse as a JSON object or array? Returns the value or undefined. */
export function tryJsonContainer(text: string): JsonValue | undefined {
  const t = stripBom(text).trim();
  const a = t[0];
  const z = t[t.length - 1];
  if (!((a === "{" && z === "}") || (a === "[" && z === "]"))) return undefined;
  try { return JSON.parse(t) as JsonValue; } catch { return undefined; }
}

export function describeJson(v: JsonValue): string {
  if (Array.isArray(v)) return `JSON array with ${v.length.toLocaleString("en-US")} item${v.length === 1 ? "" : "s"}`;
  if (isPlainObject(v)) { const k = Object.keys(v).length; return `JSON object with ${k.toLocaleString("en-US")} key${k === 1 ? "" : "s"}`; }
  return "JSON value";
}
