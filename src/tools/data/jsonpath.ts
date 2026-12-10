/** JSONPath queries with jsonpath-plus (safe evaluator, no eval()). Pure functions, safe in Node tests. */
import { JSONPath } from "jsonpath-plus";
import { isPlainObject, pathOf, prettyPath, type JsonValue } from "./json";

export interface QueryResult {
  values: unknown[];
  paths: string[];
}

/** Checks brackets, parentheses and quotes, which jsonpath-plus silently tolerates. */
export function checkQuery(q: string): string | null {
  const t = q.trim();
  if (!t) return "Type a query, for example $.data.items[*].id";
  if (!/^[$@]/.test(t)) return "A JSONPath query starts with $ (the root), for example $.data";
  const stack: string[] = [];
  let quote: string | null = null;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (quote) { if (c === "\\") i++; else if (c === quote) quote = null; continue; }
    if (c === "'" || c === '"') quote = c;
    else if (c === "[" || c === "(") stack.push(c);
    else if (c === "]" || c === ")") {
      const open = stack.pop();
      if ((c === "]" && open !== "[") || (c === ")" && open !== "(")) return `Unexpected '${c}' at character ${i + 1}.`;
    }
  }
  if (quote) return `Missing closing ${quote} quote.`;
  if (stack.length) return `Missing '${stack[stack.length - 1] === "[" ? "]" : ")"}' at the end of the query.`;
  if (/\.\.\.|\.$/.test(t) && !/\.\.$/.test(t)) return "The query ends with a '.'; add a key name after it.";
  return null;
}

export function runQuery(json: unknown, query: string): QueryResult {
  const problem = checkQuery(query);
  if (problem) throw new Error(problem);
  const all = JSONPath({ path: query.trim(), json: json as object, wrap: true, resultType: "all", eval: "safe" }) as { path: string; value: unknown }[] | undefined;
  const list = Array.isArray(all) ? all : [];
  return { values: list.map((r) => r.value), paths: list.map((r) => prettyPath(r.path)) };
}

/* ---------- example queries for the loaded JSON ---------- */

const IDENT = /^[A-Za-z_$][\w$]*$/;
const child = (k: string) => (IDENT.test(k) ? "." + k : `['${k.replace(/'/g, "\\'")}']`);

/** A few useful queries for this JSON: all items, one field of every item, a filter, a deep search. */
export function suggestQueries(value: JsonValue): string[] {
  const out: string[] = [];
  // Breadth-first search for the first array of objects.
  const queue: { v: JsonValue; path: (string | number)[] }[] = [{ v: value, path: [] }];
  let found: { arr: Record<string, JsonValue>[]; path: (string | number)[] } | null = null;
  for (let n = 0; queue.length && n < 2000 && !found; n++) {
    const { v, path } = queue.shift()!;
    if (Array.isArray(v)) {
      if (v.length && v.every((x) => isPlainObject(x))) found = { arr: v as Record<string, JsonValue>[], path };
      else v.slice(0, 5).forEach((x, i) => queue.push({ v: x, path: [...path, i] }));
    } else if (isPlainObject(v)) {
      for (const k of Object.keys(v)) queue.push({ v: v[k], path: [...path, k] });
    }
  }
  let deepKey: string | null = null;
  if (found) {
    const P = pathOf(found.path);
    const first = found.arr[0];
    const keys = Object.keys(first);
    out.push(`${P}[*]`);
    const idKey = keys.find((k) => /^(id|.*Id|.*_id|reference|code|name)$/.test(k) && typeof first[k] !== "object") ?? keys.find((k) => typeof first[k] !== "object");
    if (idKey) out.push(`${P}[*]${child(idKey)}`);
    const numKey = keys.find((k) => typeof first[k] === "number" && k !== idKey) ?? keys.find((k) => typeof first[k] === "number");
    if (numKey) {
      const nums = found.arr.map((x) => x[numKey]).filter((x): x is number => typeof x === "number").sort((a, b) => a - b);
      const mid = nums[Math.floor((nums.length - 1) / 2)] ?? 0;
      out.push(`${P}[?(@${child(numKey)} > ${Number.isInteger(mid) ? mid : Math.floor(mid)})]`);
    }
    const strKey = keys.find((k) => k !== idKey && typeof first[k] === "string" && (first[k] as string).length <= 20 && !(first[k] as string).includes("'"));
    if (strKey) out.push(`${P}[?(@${child(strKey)} == '${first[strKey]}')]`);
    out.push(`${P}[-1:]`);
    deepKey = numKey ?? null;
  }
  if (!deepKey && isPlainObject(value)) {
    const k = Object.keys(value).find((x) => IDENT.test(x));
    if (k) out.push(`$.${k}`);
  }
  out.push(deepKey ? `$..${deepKey}` : "$..*");
  return [...new Set(out)].slice(0, 6);
}
