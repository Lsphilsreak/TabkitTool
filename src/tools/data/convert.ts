/**
 * Conversions between JSON, YAML, XML and CSV. Pure functions, safe in Node tests.
 * XML attributes use the "@_" prefix and element text next to attributes uses "#text".
 * CSV holds a list of flat records: nested objects become dot keys (payer.name, items.0.id).
 */
import YAML from "yaml";
import Papa from "papaparse";
import { XMLBuilder, XMLParser, XMLValidator } from "fast-xml-parser";
import { isPlainObject, JsonError, parseJson, stringifyJson, type JsonValue } from "./json";
import { stripBom } from "./text";

export type Fmt = "json" | "yaml" | "xml" | "csv";
export const FORMATS: { value: Fmt; label: string; ext: string; mime: string }[] = [
  { value: "json", label: "JSON", ext: "json", mime: "application/json" },
  { value: "yaml", label: "YAML", ext: "yaml", mime: "application/yaml" },
  { value: "xml", label: "XML", ext: "xml", mime: "application/xml" },
  { value: "csv", label: "CSV", ext: "csv", mime: "text/csv" },
];

export const ATTR = "@_";
export const TEXT = "#text";

export interface ConvertOptions {
  indent: number;
  /** "auto" detects the delimiter when reading CSV; writing uses "," for auto. */
  delimiter: "auto" | "," | ";" | "\t";
  /** Turn "42", "true" into numbers and booleans when reading CSV or XML. */
  typed: boolean;
  /** Turn CSV dot keys (payer.name, items.0.id) back into nested objects and arrays. */
  nest: boolean;
  /** Root element name when the JSON has no single top-level key. */
  xmlRoot: string;
  xmlDeclaration: boolean;
}

export const DEFAULT_OPTIONS: ConvertOptions = { indent: 2, delimiter: "auto", typed: true, nest: true, xmlRoot: "root", xmlDeclaration: true };

export class ConvertError extends Error {
  line?: number;
  col?: number;
  constructor(message: string, line?: number, col?: number) {
    super(message);
    this.line = line;
    this.col = col;
  }
}

export interface Parsed { value: unknown; notes: string[] }
export interface Converted { text: string; notes: string[] }

/* ---------- typed values ---------- */

const NUM = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?$/;
/** "42" → 42, "true" → true. Keeps "0123", "+855…", "1e400" and 16+ digit numbers as text. */
export function typedValue(s: string): string | number | boolean | null {
  if (s === "true") return true;
  if (s === "false") return false;
  if (s.length > 0 && s.length <= 22 && NUM.test(s)) {
    const n = Number(s);
    if (!Number.isFinite(n)) return s;
    const digits = s.replace(/^-/, "").replace(/[eE].*$/, "").replace(".", "").replace(/^0+/, "");
    if (digits.length > 15) return s;
    return n;
  }
  return s;
}

function mapStrings(v: unknown, fn: (s: string) => unknown): unknown {
  if (typeof v === "string") return fn(v);
  if (Array.isArray(v)) return v.map((x) => mapStrings(x, fn));
  if (v && typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) out[k] = mapStrings(x, fn);
    return out;
  }
  return v;
}

/* ---------- flatten / nest for CSV ---------- */

/** {a:{b:1}, t:[x,y]} → {"a.b":1, "t.0":"x", "t.1":"y"} */
export function flatten(v: unknown, prefix = "", out: Record<string, unknown> = {}): Record<string, unknown> {
  if (Array.isArray(v)) {
    if (!v.length) { if (prefix) out[prefix] = "[]"; return out; }
    v.forEach((x, i) => flatten(x, prefix ? `${prefix}.${i}` : String(i), out));
  } else if (v && typeof v === "object") {
    const keys = Object.keys(v);
    if (!keys.length) { if (prefix) out[prefix] = "{}"; return out; }
    for (const k of keys) flatten((v as Record<string, unknown>)[k], prefix ? `${prefix}.${k}` : k, out);
  } else {
    out[prefix || "value"] = v;
  }
  return out;
}

/** Reverse of flatten: {"a.b":1, "t.0":"x"} → {a:{b:1}, t:["x"]}. Empty cells under dot keys are skipped. */
export function nest(row: Record<string, unknown>): Record<string, unknown> {
  const root: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(row)) {
    const parts = key.split(".");
    if (parts.length === 1 || parts.some((p) => p === "")) { if (!(key in root)) root[key] = val === "[]" ? [] : val === "{}" ? {} : val; continue; }
    if (val === "" || val === null || val === undefined) continue;
    let cur: Record<string, unknown> | unknown[] = root;
    let ok = true;
    for (let i = 0; i < parts.length - 1; i++) {
      const p = parts[i];
      const nextIsIndex = /^\d+$/.test(parts[i + 1]);
      const slot = (cur as Record<string, unknown>)[p];
      if (slot === undefined) {
        const made = nextIsIndex ? [] : {};
        (cur as Record<string, unknown>)[p] = made;
        cur = made;
      } else if (slot && typeof slot === "object") {
        cur = slot as Record<string, unknown>;
      } else { ok = false; break; }
    }
    if (ok) (cur as Record<string, unknown>)[parts[parts.length - 1]] = val === "[]" ? [] : val === "{}" ? {} : val;
    else root[key] = val;
  }
  // Fill array holes with null so the output is valid JSON.
  const fill = (v: unknown): unknown => {
    if (Array.isArray(v)) return Array.from(v, (x) => (x === undefined ? null : fill(x)));
    if (v && typeof v === "object") { for (const k of Object.keys(v)) (v as Record<string, unknown>)[k] = fill((v as Record<string, unknown>)[k]); }
    return v;
  };
  return fill(root) as Record<string, unknown>;
}

/** Finds the list of records to write as CSV rows. */
export function findRows(v: unknown): { rows: unknown[]; at: string | null } {
  if (Array.isArray(v)) return { rows: v, at: null };
  if (isPlainObject(v)) {
    let best: { rows: unknown[]; at: string } | null = null;
    const visit = (o: Record<string, unknown>, path: string, depth: number) => {
      for (const [k, x] of Object.entries(o)) {
        const p = path ? `${path}.${k}` : k;
        if (Array.isArray(x) && x.length && x.every((r) => isPlainObject(r))) {
          if (!best || x.length > best.rows.length) best = { rows: x, at: p };
        } else if (isPlainObject(x) && depth < 3) visit(x, p, depth + 1);
      }
    };
    visit(v, "", 0);
    if (best) return best;
    return { rows: [v], at: "" };
  }
  throw new ConvertError(`CSV needs a list of records, like [{"id": 1, "name": "A"}, …]. The input is a single ${v === null ? "null" : typeof v} value.`);
}

/* ---------- parse ---------- */

export function parseAs(input: string, from: Fmt, opts: ConvertOptions): Parsed {
  const text = stripBom(input);
  const notes: string[] = [];
  if (!text.trim()) throw new ConvertError("The input is empty.");

  if (from === "json") {
    try {
      const r = parseJson(text);
      if (r.unsafeNumbers) notes.push(`${r.unsafeNumbers} integer${r.unsafeNumbers === 1 ? " is" : "s are"} too large for JavaScript and lost precision. Quote long IDs as strings.`);
      if (r.duplicates.length) notes.push(`Duplicate key "${r.duplicates[0].key}" on line ${r.duplicates[0].line}: the last value was kept.`);
      return { value: r.value, notes };
    } catch (e) {
      if (e instanceof JsonError) throw new ConvertError(e.message, e.line, e.col);
      throw e;
    }
  }

  if (from === "yaml") {
    const docs = YAML.parseAllDocuments(text);
    const list = Array.isArray(docs) ? docs : [docs];
    for (const d of list) {
      const err = d.errors[0];
      if (err) {
        const msg = err.message.split(" at line ")[0].replace(/:\s*$/, "");
        throw new ConvertError(msg.endsWith(".") ? msg : msg + ".", err.linePos?.[0].line, err.linePos?.[0].col);
      }
    }
    const values = list.map((d) => d.toJS({ maxAliasCount: 1000 }));
    if (values.length > 1) { notes.push(`The YAML has ${values.length} documents (separated by ---). They are combined into one list.`); return { value: values, notes }; }
    return { value: values[0] ?? null, notes };
  }

  if (from === "xml") {
    const v = XMLValidator.validate(text, { allowBooleanAttributes: true });
    if (v !== true) throw new ConvertError(v.err.msg, v.err.line, v.err.col);
    const parser = new XMLParser({
      ignoreAttributes: false, attributeNamePrefix: ATTR, textNodeName: TEXT, parseTagValue: false, parseAttributeValue: false,
      ignoreDeclaration: true, ignorePiTags: true, trimValues: true, allowBooleanAttributes: true,
    });
    let value = parser.parse(text) as unknown;
    if (opts.typed) value = mapStrings(value, typedValue);
    if (/<[\w:-]+[^>]*>[^<]*\S[^<]*<[\w:-]/.test(text) && /<\/[\w:-]+>[^<]*\S[^<]*</.test(text)) notes.push("Mixed text and elements inside one element are merged into #text.");
    return { value, notes };
  }

  // csv
  const res = Papa.parse<Record<string, string>>(text.replace(/\s+$/, ""), {
    header: true,
    skipEmptyLines: "greedy",
    delimiter: opts.delimiter === "auto" ? "" : opts.delimiter,
    transformHeader: (h) => h.trim(),
  });
  const fatal = res.errors.find((e) => e.type === "Quotes");
  if (fatal) throw new ConvertError(`Row ${(fatal.row ?? 0) + 1}: ${fatal.message}.`, (fatal.row ?? 0) + 2, 1);
  const fields = res.meta.fields ?? [];
  if (!fields.length || (fields.length === 1 && !fields[0])) throw new ConvertError("The CSV has no header row.");
  const mismatch = res.errors.filter((e) => e.type === "FieldMismatch");
  if (mismatch.length) {
    const e = mismatch[0];
    notes.push(`Row ${(e.row ?? 0) + 1}: ${e.message.replace(/: expected/, ", expected")}.${mismatch.length > 1 ? ` ${mismatch.length - 1} more row${mismatch.length > 2 ? "s have" : " has"} the same problem.` : ""}`);
  }
  if (opts.delimiter === "auto" && res.meta.delimiter !== ",") notes.push(`Detected ${res.meta.delimiter === "\t" ? "tab" : `"${res.meta.delimiter}"`} as the delimiter.`);
  let rows: unknown[] = res.data.map((r) => {
    const o: Record<string, unknown> = {};
    for (const f of fields) o[f] = r[f] ?? "";
    const extra = (r as Record<string, unknown>).__parsed_extra;
    if (extra) o["_extra"] = extra;
    return o;
  });
  if (opts.typed) rows = rows.map((r) => mapStrings(r, (s) => (s === "" ? s : typedValue(s))));
  if (opts.nest && fields.some((f) => f.includes("."))) rows = rows.map((r) => nest(r as Record<string, unknown>));
  return { value: rows, notes };
}

/* ---------- serialize ---------- */

const XML_NAME = /^[A-Za-z_][\w.-]*(:[A-Za-z_][\w.-]*)?$/;
function xmlName(k: string, renamed: Set<string>): string {
  if (k.startsWith(ATTR) || k === TEXT || XML_NAME.test(k)) return k;
  let s = k.replace(/[^\w.:-]/g, "_");
  if (!/^[A-Za-z_]/.test(s)) s = "_" + s;
  renamed.add(k);
  return s;
}

function forXml(v: unknown, renamed: Set<string>): unknown {
  if (Array.isArray(v)) return v.map((x) => (Array.isArray(x) ? { item: forXml(x, renamed) } : forXml(x, renamed)));
  if (v === null || v === undefined) return "";
  if (typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) out[xmlName(k, renamed)] = forXml(x, renamed);
    return out;
  }
  return v;
}

export function serialize(value: unknown, to: Fmt, opts: ConvertOptions): Converted {
  const notes: string[] = [];
  const pad = " ".repeat(opts.indent);

  if (to === "json") return { text: stringifyJson(value as JsonValue, { indent: pad }), notes };

  if (to === "yaml") {
    if (value === undefined) return { text: "", notes };
    return { text: YAML.stringify(value, { indent: opts.indent, lineWidth: 0, aliasDuplicateObjects: false }), notes };
  }

  if (to === "xml") {
    const renamed = new Set<string>();
    let root: Record<string, unknown>;
    const rootName = XML_NAME.test(opts.xmlRoot) ? opts.xmlRoot : "root";
    const keys = isPlainObject(value) ? Object.keys(value) : [];
    if (keys.length === 1 && !keys[0].startsWith(ATTR) && keys[0] !== TEXT && !Array.isArray((value as Record<string, unknown>)[keys[0]]))
      root = forXml(value, renamed) as Record<string, unknown>;
    else if (Array.isArray(value)) {
      root = { [rootName]: { item: forXml(value, renamed) } };
      notes.push(`The top-level list is wrapped in <${rootName}> with one <item> per entry.`);
    } else if (isPlainObject(value)) {
      root = { [rootName]: forXml(value, renamed) };
      if (keys.length !== 1) notes.push(`XML needs one root element, so the content is wrapped in <${rootName}>.`);
    } else {
      root = { [rootName]: value === null ? "" : value };
    }
    if (renamed.size) notes.push(`Renamed ${renamed.size} key${renamed.size === 1 ? "" : "s"} that are not valid XML names, e.g. "${[...renamed][0]}".`);
    const builder = new XMLBuilder({
      ignoreAttributes: false, attributeNamePrefix: ATTR, textNodeName: TEXT, format: true, indentBy: pad, suppressEmptyNode: true,
    });
    const body = (builder.build(root) as string).replace(/\n$/, "");
    return { text: (opts.xmlDeclaration ? '<?xml version="1.0" encoding="UTF-8"?>\n' : "") + body, notes };
  }

  // csv
  const { rows, at } = findRows(value);
  if (!rows.length) throw new ConvertError("The list is empty, so there are no rows to write.");
  if (at) notes.push(`Wrote the ${rows.length} record${rows.length === 1 ? "" : "s"} found at "${at}".`);
  else if (at === "") notes.push("The input is a single object, so it becomes one row.");
  const delimiter = opts.delimiter === "auto" ? "," : opts.delimiter;
  if (rows.every((r) => Array.isArray(r))) {
    notes.push("The input is a list of lists, so there is no header row.");
    return { text: Papa.unparse(rows as unknown[][], { delimiter, newline: "\n" }), notes };
  }
  const flat = rows.map((r) => (isPlainObject(r) ? flatten(r) : Array.isArray(r) ? flatten(r) : { value: r }));
  const columns: string[] = [];
  const seen = new Set<string>();
  for (const r of flat) for (const k of Object.keys(r)) if (!seen.has(k)) { seen.add(k); columns.push(k); }
  const data = flat.map((r) => columns.map((c) => { const x = r[c]; return x === null || x === undefined ? "" : typeof x === "object" ? JSON.stringify(x) : String(x); }));
  if (columns.some((c) => c.includes("."))) notes.push("Nested values are flattened into dot columns, like payer.name or items.0.id.");
  return { text: Papa.unparse({ fields: columns, data }, { delimiter, newline: "\n" }), notes };
}

export function convert(text: string, from: Fmt, to: Fmt, opts: ConvertOptions = DEFAULT_OPTIONS): Converted {
  const p = parseAs(text, from, opts);
  const s = serialize(p.value, to, opts);
  return { text: s.text, notes: [...p.notes, ...s.notes] };
}

/* ---------- detection ---------- */

const KEY_LINE = /^\s*(- +)?(["'][^"']+["']|[A-Za-z_$][\w .$/@-]*):(\s|$)/;

/** Clearly YAML: several "key: value" lines, not JSON, not a PEM block or HTTP request. */
export function looksLikeYaml(input: string): boolean {
  const t = stripBom(input).trim();
  if (t.length < 8 || /^[[{<"]/.test(t) || t.includes("-----BEGIN") || !t.includes(":")) return false;
  const lines = t.split("\n", 300).map((l) => l.replace(/\r$/, "")).filter((l) => l.trim() && !/^\s*#/.test(l) && l.trim() !== "---");
  if (lines.length < 2) return false;
  if (/^[A-Z]+ \S+ HTTP\/\d/.test(lines[0])) return false;
  let keys = 0;
  let items = 0;
  let other = 0;
  for (const l of lines) {
    if (KEY_LINE.test(l)) keys++;
    else if (/^\s*- /.test(l)) items++;
    else if (/^\s+\S/.test(l)) items += 0.5; // indented continuation of a block scalar
    else other++;
  }
  if (keys < 2 || other > lines.length * 0.15) return false;
  if (!KEY_LINE.test(lines[0]) && !/^\s*- /.test(lines[0])) return false;
  if (t.length > 100_000) return true;
  try {
    const v = YAML.parse(t, { maxAliasCount: 50 });
    return isPlainObject(v) || (Array.isArray(v) && v.length > 0 && v.every((x) => isPlainObject(x)));
  } catch { return false; }
}

function countFields(line: string, d: string): number {
  let n = 1;
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') q = !q;
    else if (c === d && !q) n++;
  }
  return n;
}

/** CSV with a header row and at least 2 data rows of the same column count (comma, semicolon or tab). */
export function looksLikeCsv(input: string): false | { delimiter: string; columns: number; rows: number } {
  const t = stripBom(input).trim();
  if (t.length < 8 || /^[[{<]/.test(t)) return false;
  const lines = t.split("\n", 40).map((l) => l.replace(/\r$/, "")).filter((l) => l.trim());
  if (lines.length < 3) return false;
  for (const d of [",", ";", "\t"]) {
    if (!lines[0].includes(d)) continue;
    const n = countFields(lines[0], d);
    if (n < 2) continue;
    const sample = t.length > 4000 ? lines.slice(0, -1) : lines; // the last line may be cut off
    if (!sample.every((l) => countFields(l, d) === n)) continue;
    const header = lines[0].split(d).map((h) => h.trim().replace(/^"|"$/g, ""));
    if (header.some((h) => !h) || header.every((h) => /^-?[\d.]+$/.test(h))) continue;
    if (header.some((h) => h.length > 60)) continue;
    return { delimiter: d, columns: n, rows: t.split("\n").filter((l) => l.trim()).length - 1 };
  }
  return false;
}

export function looksLikeXml(input: string): boolean {
  const t = stripBom(input).trim();
  return /^<(\?xml|[A-Za-z_][\w:.-]*[\s>/])/.test(t) && t.endsWith(">");
}

/** Best guess of a text's format, for picking the "From" selector. */
export function guessFormat(text: string): Fmt | null {
  const t = stripBom(text).trim();
  if (!t) return null;
  if (/^[[{]/.test(t)) return "json";
  if (looksLikeXml(t)) return "xml";
  if (looksLikeCsv(t)) return "csv";
  if (looksLikeYaml(t)) return "yaml";
  return null;
}
