/**
 * XML tokenizer, pretty printer and minifier. Keeps comments, CDATA, processing instructions,
 * DOCTYPE, entities and attribute quotes exactly. Works without a DOM (Node tests).
 * Validation uses fast-xml-parser's XMLValidator, which reports line and column.
 */
import { XMLValidator } from "fast-xml-parser";
import { lineCol, stripBom, type PosError } from "./text";

export interface Attr { name: string; value: string | null; quote: string }

export type Token =
  | { t: "pi"; raw: string; pos: number }
  | { t: "comment"; raw: string; pos: number }
  | { t: "cdata"; raw: string; pos: number }
  | { t: "doctype"; raw: string; pos: number }
  | { t: "open"; name: string; attrs: Attr[]; selfClose: boolean; pos: number }
  | { t: "close"; name: string; pos: number }
  | { t: "text"; raw: string; pos: number };

export class XmlError extends Error implements PosError {
  line: number;
  col: number;
  constructor(message: string, line: number, col: number) {
    super(message);
    this.line = line;
    this.col = col;
  }
}

const NAME_START = /[A-Za-z_:À-￿]/;
const ATTR_RE = /\s*([^\s=/>"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"']+)))?/y;

export function tokenize(input: string): Token[] {
  const s = input;
  const n = s.length;
  const out: Token[] = [];
  let i = s.charCodeAt(0) === 0xfeff ? 1 : 0;
  const err = (msg: string, at: number): never => { const p = lineCol(s, at); throw new XmlError(msg, p.line, p.col); };
  const until = (end: string, from: number, what: string) => {
    const j = s.indexOf(end, from);
    if (j === -1) err(`${what} is not closed: '${end}' is missing.`, from);
    return j + end.length;
  };

  while (i < n) {
    const lt = s.indexOf("<", i);
    if (lt === -1) { out.push({ t: "text", raw: s.slice(i), pos: i }); break; }
    if (lt > i) out.push({ t: "text", raw: s.slice(i, lt), pos: i });
    i = lt;
    if (s.startsWith("<!--", i)) {
      const e = until("-->", i + 4, "A comment");
      out.push({ t: "comment", raw: s.slice(i, e), pos: i }); i = e;
    } else if (s.startsWith("<![CDATA[", i)) {
      const e = until("]]>", i + 9, "A CDATA section");
      out.push({ t: "cdata", raw: s.slice(i, e), pos: i }); i = e;
    } else if (s.startsWith("<?", i)) {
      const e = until("?>", i + 2, "A processing instruction");
      out.push({ t: "pi", raw: s.slice(i, e), pos: i }); i = e;
    } else if (/^<!DOCTYPE/i.test(s.slice(i, i + 9))) {
      let j = i + 9;
      let depth = 0;
      let q: string | null = null;
      for (; j < n; j++) {
        const c = s[j];
        if (q) { if (c === q) q = null; continue; }
        if (c === '"' || c === "'") q = c;
        else if (c === "[") depth++;
        else if (c === "]") depth--;
        else if (c === ">" && depth <= 0) break;
      }
      if (j >= n) err("The DOCTYPE is not closed with '>'.", i);
      out.push({ t: "doctype", raw: s.slice(i, j + 1), pos: i }); i = j + 1;
    } else if (s[i + 1] === "/") {
      const e = s.indexOf(">", i);
      if (e === -1) err("A closing tag is not closed with '>'.", i);
      const name = s.slice(i + 2, e).trim();
      if (!name) err("A closing tag has no name.", i);
      out.push({ t: "close", name, pos: i }); i = e + 1;
    } else if (NAME_START.test(s[i + 1] ?? "")) {
      let j = i + 1;
      while (j < n && !/[\s/>]/.test(s[j])) j++;
      const name = s.slice(i + 1, j);
      const attrs: Attr[] = [];
      for (;;) {
        while (j < n && /\s/.test(s[j])) j++;
        if (j >= n) err(`The tag <${name}> is not closed with '>'.`, i);
        if (s[j] === ">") { out.push({ t: "open", name, attrs, selfClose: false, pos: i }); i = j + 1; break; }
        if (s[j] === "/" && s[j + 1] === ">") { out.push({ t: "open", name, attrs, selfClose: true, pos: i }); i = j + 2; break; }
        if (s[j] === "<") err(`The tag <${name}> is not closed with '>' before the next '<'.`, i);
        ATTR_RE.lastIndex = j;
        const m = ATTR_RE.exec(s);
        if (!m || m[0].length === 0) {
          if (s[j] === '"' || s[j] === "'") {
            const close = s.indexOf(s[j], j + 1);
            if (close === -1) err(`An attribute value in <${name}> is missing its closing quote.`, j);
          }
          err(`Unexpected ${s[j] === "/" ? "'/'" : `'${s[j]}'`} in the tag <${name}>.`, j);
        }
        const value = m![2] ?? m![3] ?? m![4] ?? null;
        const quote = m![2] !== undefined ? '"' : m![3] !== undefined ? "'" : m![4] !== undefined ? '"' : "";
        attrs.push({ name: m![1], value, quote });
        j = ATTR_RE.lastIndex;
      }
    } else {
      // A lone '<' (invalid XML, but keep it as text so formatting still works).
      out.push({ t: "text", raw: "<", pos: i }); i++;
    }
  }
  return out;
}

/* ---------- tree ---------- */

export type XNode =
  | { k: "el"; name: string; attrs: Attr[]; selfClose: boolean; children: XNode[] }
  | { k: "text"; raw: string }
  | { k: "cdata" | "comment" | "pi" | "doctype"; raw: string };

export function buildTree(tokens: Token[]): XNode[] {
  const root: XNode[] = [];
  const stack: { name: string; children: XNode[] }[] = [];
  const kids = () => (stack.length ? stack[stack.length - 1].children : root);
  for (const tk of tokens) {
    if (tk.t === "open") {
      const el: XNode = { k: "el", name: tk.name, attrs: tk.attrs, selfClose: tk.selfClose, children: [] };
      kids().push(el);
      if (!tk.selfClose) stack.push(el);
    } else if (tk.t === "close") {
      const at = stack.map((e) => e.name).lastIndexOf(tk.name);
      if (at !== -1) stack.length = at; // tolerant: also closes unclosed children
    } else if (tk.t === "text") {
      const list = kids();
      const last = list[list.length - 1];
      if (last && last.k === "text") last.raw += tk.raw;
      else list.push({ k: "text", raw: tk.raw });
    } else {
      kids().push({ k: tk.t, raw: tk.raw });
    }
  }
  return root;
}

/* ---------- printing ---------- */

export interface XmlFormatOptions {
  indent: string;
  /** Put each attribute on its own line when the tag is longer than this. 0 = never. */
  wrapAttributes?: number;
}

const attrText = (a: Attr) => (a.value === null ? a.name : `${a.name}=${a.quote}${a.value}${a.quote}`);
const openTag = (el: { name: string; attrs: Attr[] }, close: string, pad: string, wrap: number) => {
  const one = `<${el.name}${el.attrs.map((a) => " " + attrText(a)).join("")}${close}`;
  if (!wrap || el.attrs.length < 2 || pad.length + one.length <= wrap) return one;
  const cont = "\n" + pad.replace(/[^\t]/g, " ") + " ".repeat(el.name.length + 2);
  return `<${el.name} ${el.attrs.map(attrText).join(cont)}${close}`;
};

const preserves = (el: { attrs: Attr[] }) => el.attrs.some((a) => a.name === "xml:space" && a.value === "preserve");

function rawInner(nodes: XNode[]): string {
  return nodes.map((c) => {
    if (c.k === "el") {
      const open = `<${c.name}${c.attrs.map((a) => " " + attrText(a)).join("")}`;
      return c.selfClose ? open + "/>" : `${open}>${rawInner(c.children)}</${c.name}>`;
    }
    return c.raw;
  }).join("");
}

export function formatXml(input: string, opts: XmlFormatOptions): string {
  const nodes = buildTree(tokenize(stripBom(input)));
  const unit = opts.indent;
  const wrap = opts.wrapAttributes ?? 0;
  const lines: string[] = [];

  const emit = (list: XNode[], depth: number) => {
    const pad = unit.repeat(depth);
    for (const c of list) {
      if (c.k === "text") {
        const parts = c.raw.split("\n").map((l) => l.trim()).filter(Boolean);
        for (const p of parts) lines.push(pad + p);
      } else if (c.k === "el") {
        if (c.selfClose) { lines.push(pad + openTag(c, "/>", pad, wrap)); continue; }
        const head = openTag(c, ">", pad, wrap);
        if (preserves(c)) { lines.push(pad + head + rawInner(c.children) + `</${c.name}>`); continue; }
        const meaningful = c.children.filter((x) => !(x.k === "text" && !x.raw.trim()));
        if (!meaningful.length) { lines.push(`${pad}${head}</${c.name}>`); continue; }
        if (meaningful.every((x) => x.k === "text" || x.k === "cdata")) {
          const inner = meaningful.length === 1 && meaningful[0].k === "text" ? meaningful[0].raw.trim() : rawInner(c.children).trim();
          if (!inner.includes("\n")) { lines.push(`${pad}${head}${inner}</${c.name}>`); continue; }
        }
        lines.push(pad + head);
        emit(c.children, depth + 1);
        lines.push(`${pad}</${c.name}>`);
      } else {
        lines.push(pad + c.raw);
      }
    }
  };
  emit(nodes, 0);
  return lines.join("\n");
}

export function minifyXml(input: string, opts: { removeComments?: boolean } = {}): string {
  const nodes = buildTree(tokenize(stripBom(input)));
  const out: string[] = [];
  const walk = (list: XNode[], keepSpace: boolean) => {
    for (const c of list) {
      if (c.k === "text") { if (keepSpace || c.raw.trim()) out.push(keepSpace ? c.raw : c.raw.replace(/^\s*\n\s*|\s*\n\s*$/g, "")); }
      else if (c.k === "comment") { if (!opts.removeComments) out.push(c.raw); }
      else if (c.k === "el") {
        const open = `<${c.name}${c.attrs.map((a) => " " + attrText(a)).join("")}`;
        if (c.selfClose) { out.push(open + "/>"); continue; }
        out.push(open + ">");
        walk(c.children, keepSpace || preserves(c));
        out.push(`</${c.name}>`);
      } else out.push(c.raw);
    }
  };
  walk(nodes, false);
  return out.join("");
}

/* ---------- validation & info ---------- */

export function validateXml(input: string): XmlError | null {
  const text = stripBom(input);
  const r = XMLValidator.validate(text);
  if (r === true) {
    // The validator accepts several root elements; XML allows exactly one.
    let depth = 0;
    let roots = 0;
    for (const t of tokenize(text)) {
      if (t.t === "open") {
        if (depth === 0 && ++roots === 2) { const p = lineCol(text, t.pos); return new XmlError(`There is more than one root element: <${t.name}> follows the first one. XML needs exactly one.`, p.line, p.col); }
        if (!t.selfClose) depth++;
      } else if (t.t === "close") depth--;
    }
    return null;
  }
  let msg = r.err.msg.replace(/\.$/, "") + ".";
  if (r.err.code === "InvalidXml" && /multiple root|Multiple possible root/i.test(r.err.msg)) msg = "There is more than one root element. XML needs exactly one.";
  return new XmlError(msg, r.err.line, r.err.col);
}

export interface XmlStats { elements: number; attributes: number; depth: number; comments: number }

export function xmlStats(nodes: XNode[]): XmlStats {
  const s: XmlStats = { elements: 0, attributes: 0, depth: 0, comments: 0 };
  const walk = (list: XNode[], d: number) => {
    for (const c of list) {
      if (c.k === "el") {
        s.elements++;
        s.attributes += c.attrs.filter((a) => !a.name.startsWith("xmlns")).length;
        if (d + 1 > s.depth) s.depth = d + 1;
        walk(c.children, d + 1);
      } else if (c.k === "comment") s.comments++;
    }
  };
  walk(nodes, 0);
  return s;
}

const SOAP11 = "http://schemas.xmlsoap.org/soap/envelope/";
const SOAP12 = "http://www.w3.org/2003/05/soap-envelope";
const local = (name: string) => name.slice(name.indexOf(":") + 1);
const textOf = (el: XNode): string => (el.k === "el" ? el.children.map((c) => (c.k === "text" ? c.raw : c.k === "cdata" ? c.raw.slice(9, -3) : c.k === "el" ? textOf(c) : "")).join("").trim() : "");

export interface SoapInfo {
  version: "1.1" | "1.2" | null;
  hasHeader: boolean;
  operation: string | null;
  fault: { code: string; message: string } | null;
}

/** Recognises a SOAP envelope and pulls out the operation name or the fault. */
export function soapInfo(nodes: XNode[]): SoapInfo | null {
  const root = nodes.find((n) => n.k === "el");
  if (!root || root.k !== "el" || local(root.name) !== "Envelope") return null;
  const ns = root.attrs.map((a) => a.value ?? "");
  const version = ns.includes(SOAP12) ? "1.2" : ns.includes(SOAP11) ? "1.1" : null;
  const els = root.children.filter((c): c is Extract<XNode, { k: "el" }> => c.k === "el");
  const body = els.find((c) => local(c.name) === "Body");
  const first = body?.children.find((c): c is Extract<XNode, { k: "el" }> => c.k === "el");
  let fault: SoapInfo["fault"] = null;
  if (first && local(first.name) === "Fault") {
    const kids = first.children.filter((c): c is Extract<XNode, { k: "el" }> => c.k === "el");
    const find = (n: string) => kids.find((k) => local(k.name) === n);
    const code = find("faultcode") ?? find("Code");
    const reason = find("faultstring") ?? find("Reason");
    fault = { code: code ? textOf(code).replace(/\s+/g, " ") : "", message: reason ? textOf(reason).replace(/\s+/g, " ") : "" };
  }
  return { version, hasHeader: els.some((c) => local(c.name) === "Header"), operation: first && !fault ? first.name : null, fault };
}
