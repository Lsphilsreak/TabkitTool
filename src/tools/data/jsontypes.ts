/**
 * JSON sample → TypeScript interfaces or Kotlin data classes.
 * Every element of an array is merged into one shape, so keys missing from some elements become
 * optional and `null` makes a field nullable. Pure, safe in Node tests.
 */
import { JsonNum, isPlainObject, type JsonValue } from "./json";

type Prim = "string" | "int" | "long" | "double" | "bool";

interface Shape {
  prims: Set<Prim>;
  nullable: boolean;
  obj: ObjShape | null;
  /** Item shape when this is an array; `empty` arrays have no items to learn from. */
  arr: { item: Shape | null } | null;
}
interface ObjShape { fields: Map<string, { shape: Shape; count: number }>; count: number; name?: string }

const INT_MAX = 2 ** 31 - 1, INT_MIN = -(2 ** 31);
const empty = (): Shape => ({ prims: new Set(), nullable: false, obj: null, arr: null });

function numKind(v: number | JsonNum): Prim {
  if (v instanceof JsonNum) {
    if (!/^-?\d+$/.test(v.raw)) return "double";
    const b = BigInt(v.raw);
    return b >= BigInt(INT_MIN) && b <= BigInt(INT_MAX) ? "int" : "long";
  }
  if (!Number.isInteger(v)) return "double";
  return v >= INT_MIN && v <= INT_MAX ? "int" : "long";
}

function infer(v: JsonValue): Shape {
  const s = empty();
  if (v === null) s.nullable = true;
  else if (typeof v === "string") s.prims.add("string");
  else if (typeof v === "boolean") s.prims.add("bool");
  else if (typeof v === "number" || v instanceof JsonNum) s.prims.add(numKind(v));
  else if (Array.isArray(v)) {
    let item: Shape | null = null;
    for (const x of v) item = item ? merge(item, infer(x)) : infer(x);
    s.arr = { item };
  } else if (isPlainObject(v)) {
    const o: ObjShape = { fields: new Map(), count: 1 };
    for (const [k, x] of Object.entries(v)) o.fields.set(k, { shape: infer(x), count: 1 });
    s.obj = o;
  }
  return s;
}

function mergeObj(a: ObjShape, b: ObjShape): ObjShape {
  const fields = new Map(a.fields);
  for (const [k, f] of b.fields) {
    const old = fields.get(k);
    fields.set(k, old ? { shape: merge(old.shape, f.shape), count: old.count + f.count } : f);
  }
  return { fields, count: a.count + b.count };
}

function merge(a: Shape, b: Shape): Shape {
  const prims = new Set([...a.prims, ...b.prims]);
  // numbers widen: int → long → double
  if (prims.has("double")) { prims.delete("int"); prims.delete("long"); }
  else if (prims.has("long")) prims.delete("int");
  return {
    prims,
    nullable: a.nullable || b.nullable,
    obj: a.obj && b.obj ? mergeObj(a.obj, b.obj) : a.obj ?? b.obj,
    arr: a.arr && b.arr ? { item: a.arr.item && b.arr.item ? merge(a.arr.item, b.arr.item) : a.arr.item ?? b.arr.item } : a.arr ?? b.arr,
  };
}

/* ---------- names ---------- */

const words = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, "$1 $2").split(/[^A-Za-z0-9]+/).filter(Boolean);
export function pascal(s: string): string {
  const w = words(s).map((x) => x[0].toUpperCase() + x.slice(1).toLowerCase()).join("");
  return !w ? "Item" : /^\d/.test(w) ? "T" + w : w;
}
export function camel(s: string): string {
  const p = pascal(s);
  return p[0].toLowerCase() + p.slice(1);
}
export function singular(s: string): string {
  if (/ies$/i.test(s)) return s.slice(0, -3) + "y";
  if (/(ss|x|ch|sh)es$/i.test(s)) return s.slice(0, -2);
  if (/[^s]s$/i.test(s)) return s.slice(0, -1);
  return s + "Item";
}

/** Gives every object shape a unique type name, root first, in order of appearance. */
function nameAll(root: Shape, rootName: string): ObjShape[] {
  const used = new Map<string, number>();
  const order: ObjShape[] = [];
  const give = (o: ObjShape, base: string) => {
    if (o.name) return;
    const n = used.get(base) ?? 0;
    used.set(base, n + 1);
    o.name = n ? base + (n + 1) : base;
    order.push(o);
  };
  const walk = (s: Shape, base: string) => {
    if (s.obj) {
      give(s.obj, base);
      for (const [k, f] of s.obj.fields) walk(f.shape, pascal(k));
    }
    if (s.arr?.item) walk(s.arr.item, s.obj ? base + "Item" : pascal(singular(base)) === base ? base + "Item" : pascal(singular(base)));
  };
  if (root.arr && !root.obj) {
    if (root.arr.item) walk(root.arr.item, rootName);
  } else walk(root, rootName);
  return order;
}

/* ---------- TypeScript ---------- */

export interface TsOptions { rootName: string; style: "interface" | "type"; optional: boolean; exported: boolean; readonly: boolean }

const TS_PRIM: Record<Prim, string> = { string: "string", int: "number", long: "number", double: "number", bool: "boolean" };

function tsType(s: Shape | null): string {
  if (!s) return "unknown";
  const parts = new Set<string>();
  for (const p of s.prims) parts.add(TS_PRIM[p]);
  if (s.obj) parts.add(s.obj.name!);
  if (s.arr) {
    const it = tsType(s.arr.item);
    parts.add(/[|&]/.test(it) ? `(${it})[]` : `${it}[]`);
  }
  if (!parts.size && !s.nullable) return "unknown";
  const out = [...parts];
  if (s.nullable) out.push("null");
  return out.join(" | ");
}

const tsKey = (k: string) => (/^[A-Za-z_$][\w$]*$/.test(k) ? k : JSON.stringify(k));

export function toTypeScript(value: JsonValue, o: TsOptions): string {
  const root = infer(value);
  if (!root.obj && !root.arr) throw new Error("Paste a JSON object, or an array of objects.");
  const objs = nameAll(root, o.rootName);
  const ex = o.exported ? "export " : "";
  const ro = o.readonly ? "readonly " : "";
  const blocks = objs.map((ob) => {
    const lines = [...ob.fields].map(([k, f]) => `  ${ro}${tsKey(k)}${o.optional && f.count < ob.count ? "?" : ""}: ${tsType(f.shape)};`);
    const body = lines.length ? `{\n${lines.join("\n")}\n}` : "Record<string, unknown>";
    return o.style === "interface" && lines.length ? `${ex}interface ${ob.name} ${body}` : `${ex}type ${ob.name} = ${body};`;
  });
  if (root.arr && !root.obj) blocks.unshift(`${ex}type ${o.rootName}List = ${tsType(root)};`);
  return blocks.join("\n\n") + "\n";
}

/* ---------- Kotlin ---------- */

export interface KtOptions { rootName: string; library: "kotlinx" | "gson" | "moshi" | "none"; optional: boolean }

const KT_PRIM: Record<Prim, string> = { string: "String", int: "Int", long: "Long", double: "Double", bool: "Boolean" };
const KT_KEYWORDS = new Set("as break class continue do else false for fun if in interface is null object package return super this throw true try typealias typeof val var when while".split(" "));

function ktType(s: Shape | null, anyType: string): { t: string; nullable: boolean } {
  if (!s) return { t: anyType, nullable: true };
  const kinds = s.prims.size + (s.obj ? 1 : 0) + (s.arr ? 1 : 0);
  if (kinds === 0) return { t: anyType, nullable: true };
  if (kinds > 1) return { t: anyType, nullable: s.nullable || anyType === "Any" };
  let t: string;
  if (s.obj) t = s.obj.name!;
  else if (s.arr) { const it = ktType(s.arr.item, anyType); t = `List<${it.t}${it.nullable ? "?" : ""}>`; }
  else t = KT_PRIM[[...s.prims][0]];
  return { t, nullable: s.nullable };
}

export function toKotlin(value: JsonValue, o: KtOptions): string {
  const root = infer(value);
  if (!root.obj && !root.arr) throw new Error("Paste a JSON object, or an array of objects.");
  const objs = nameAll(root, o.rootName);
  const anyType = o.library === "kotlinx" ? "JsonElement" : "Any";
  let usesAny = false;
  const classes = objs.map((ob) => {
    const props = [...ob.fields].map(([k, f]) => {
      const { t, nullable } = ktType(f.shape, anyType);
      if (t.includes(anyType)) usesAny = true;
      const missing = o.optional && f.count < ob.count;
      let name = camel(k);
      if (KT_KEYWORDS.has(name)) name = "`" + name + "`";
      const rename = name.replace(/`/g, "") !== k;
      const ann = !rename || o.library === "none" ? ""
        : o.library === "kotlinx" ? `@SerialName(${JSON.stringify(k)}) `
        : o.library === "gson" ? `@SerializedName(${JSON.stringify(k)}) `
        : `@Json(name = ${JSON.stringify(k)}) `;
      const opt = nullable || missing;
      return `    ${ann}val ${name}: ${t}${opt ? "? = null" : ""},`;
    });
    const head = o.library === "kotlinx" ? "@Serializable\n" : o.library === "moshi" ? "@JsonClass(generateAdapter = true)\n" : "";
    return props.length ? `${head}data class ${ob.name}(\n${props.join("\n")}\n)` : `${head}class ${ob.name}`;
  });
  const imports = o.library === "kotlinx" ? ["kotlinx.serialization.SerialName", "kotlinx.serialization.Serializable", ...(usesAny ? ["kotlinx.serialization.json.JsonElement"] : [])]
    : o.library === "gson" ? ["com.google.gson.annotations.SerializedName"]
    : o.library === "moshi" ? ["com.squareup.moshi.Json", "com.squareup.moshi.JsonClass"] : [];
  const head = imports.length ? imports.map((i) => `import ${i}`).join("\n") + "\n\n" : "";
  const alias = root.arr && !root.obj ? `typealias ${o.rootName}List = ${(() => { const r = ktType(root, anyType); return r.t; })()}\n\n` : "";
  return head + alias + classes.join("\n\n") + "\n";
}

/** Number of named types the sample produces (for the page's summary line). */
export function countTypes(value: JsonValue): number {
  const root = infer(value);
  return root.obj || root.arr ? nameAll(root, "Root").length : 0;
}
