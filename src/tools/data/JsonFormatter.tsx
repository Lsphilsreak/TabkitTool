/** JSON formatter: format, minify, validate, escape/unescape, sort keys, tree view. */
import { useDeferredValue, useMemo, useState } from "react";
import { Braces, ChevronsDownUp, ChevronsUpDown, PackageOpen } from "lucide-react";
import type { ToolDef, ToolProps } from "../../core/types";
import { useRecord } from "../../lib/history";
import { Button, Checkbox, CodeArea, Cols, CopyButton, DownloadButton, Field, Figs, LinkButton, Note, Pane, Row, Segmented, Select, Status } from "../../components/ui";
import { formatBytes, plural } from "../../lib/bytes";
import { useStored } from "../../lib/store";
import { describeJson, escapeJson, expandNestedJson, JsonError, jsonStats, parseJson, stringifyJson, tryJsonContainer, unescapeJson, type JsonValue } from "./json";
import { JsonTree } from "./JsonTree";
import { ErrorBlock, OpenFileButton } from "./shared";
import { byteSize } from "./text";

export const JSON_SAMPLE = `{
  "status": "success",
  "code": "00",
  "message": "Payment completed",
  "data": {
    "transactionId": "TXN-20261210-000482",
    "reference": "INV-88213",
    "amount": 125.50,
    "fee": 0.25,
    "currency": "USD",
    "createdAt": "2026-12-10T09:42:17+07:00",
    "payer": { "name": "Sok Dara", "accountId": "sok_dara@devb", "phone": "+855 12 345 678" },
    "items": [
      { "id": 1, "description": "Mobile top-up", "amount": 100.00 },
      { "id": 2, "description": "Internet bill", "amount": 25.50 }
    ],
    "settled": true,
    "refund": null
  }
}`;

type Mode = "format" | "minify" | "escape";
type Indent = "2" | "4" | "tab";
const INDENTS: Record<Indent, string> = { "2": "  ", "4": "    ", tab: "\t" };

type Parsed =
  | { kind: "empty" }
  | { kind: "error"; error: JsonError }
  | { kind: "ok"; value: JsonValue; duplicates: { key: string; line: number }[]; unsafe: number; escaped: null | { text: string; levels: number } };

function parse(text: string): Parsed {
  if (!text.trim()) return { kind: "empty" };
  try {
    const r = parseJson(text, { lossless: true });
    if (typeof r.value === "string") {
      const u = unescapeJson(text);
      if (u) { const inner = parseJson(u.text, { lossless: true }); return { kind: "ok", value: inner.value, duplicates: inner.duplicates, unsafe: inner.unsafeNumbers, escaped: u }; }
    }
    return { kind: "ok", value: r.value, duplicates: r.duplicates, unsafe: r.unsafeNumbers, escaped: null };
  } catch (e) {
    const u = unescapeJson(text);
    if (u) { const inner = parseJson(u.text, { lossless: true }); return { kind: "ok", value: inner.value, duplicates: inner.duplicates, unsafe: inner.unsafeNumbers, escaped: u }; }
    if (e instanceof JsonError) return { kind: "error", error: e };
    return { kind: "error", error: new JsonError((e as Error).message, text, 0) };
  }
}

function JsonFormatter({ input }: ToolProps) {
  const [text, setText] = useState(() => input ?? JSON_SAMPLE);
  useRecord(text);
  const [mode, setMode] = useState<Mode>("format");
  const [indent, setIndent] = useStored<Indent>("json-indent", "2");
  const [sortKeys, setSortKeys] = useStored("json-sort-keys", false);
  const [expand, setExpand] = useState(false);
  const [view, setView] = useState<"text" | "tree">("text");
  const [tree, setTree] = useState({ depth: 2, gen: 0 });
  const deferred = useDeferredValue(text);
  const stale = deferred !== text;

  const parsed = useMemo(() => parse(deferred), [deferred]);

  const shaped = useMemo(() => {
    if (parsed.kind !== "ok") return null;
    return expand ? expandNestedJson(parsed.value, { lossless: true }) : { value: parsed.value, count: 0 };
  }, [parsed, expand]);

  const output = useMemo(() => {
    if (!shaped) return "";
    const v = shaped.value;
    if (mode === "minify") return stringifyJson(v, { sortKeys });
    if (mode === "escape") return escapeJson(stringifyJson(v, { sortKeys }));
    return stringifyJson(v, { indent: INDENTS[indent], sortKeys });
  }, [shaped, mode, indent, sortKeys]);

  const stats = useMemo(() => (shaped ? jsonStats(shaped.value) : null), [shaped]);
  const inSize = useMemo(() => byteSize(deferred), [deferred]);
  const outSize = useMemo(() => byteSize(output), [output]);
  const showTree = view === "tree" && mode !== "escape" && shaped;

  const unescape = () => { if (parsed.kind === "ok" && parsed.escaped) setText(stringifyJson(parsed.value, { indent: INDENTS[indent] })); };

  return (
    <Cols>
      <Pane title="Input" actions={<OpenFileButton accept=".json,application/json,text/plain" onText={(t) => setText(t)} />}>
        <Field label="JSON" htmlFor="json-in"
          action={<span className="flex gap-1"><LinkButton onClick={() => setText(JSON_SAMPLE)}>Sample</LinkButton><LinkButton onClick={() => { setText(""); document.getElementById("json-in")?.focus(); }}>Clear</LinkButton></span>}>
          <CodeArea id="json-in" size="lg" value={text} onChange={(e) => setText(e.target.value)}
            placeholder='Paste JSON, e.g. {"id": 1, "items": [1, 2, 3]}, or an escaped string like "{\"id\":1}"' />
        </Field>
        {parsed.kind === "empty" && <Status>Paste JSON to format and validate it.</Status>}
        {parsed.kind === "error" && <ErrorBlock text={deferred} error={parsed.error} areaId="json-in" />}
        {parsed.kind === "ok" && !parsed.escaped && (
          <Status kind="ok">Valid JSON: {describeJson(parsed.value).replace(/^JSON /, "")}{deferred.charCodeAt(0) === 0xfeff ? ". A byte order mark (BOM) at the start was ignored" : ""}.</Status>
        )}
        {parsed.kind === "ok" && parsed.escaped && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-500/25 bg-indigo-500/[.06] px-3.5 py-2.5">
            <Status kind="info">This is escaped JSON{parsed.escaped.levels > 1 ? ` (${parsed.escaped.levels} levels deep)` : ""}. The output shows the JSON inside it.</Status>
            <Button size="sm" variant="primary" onClick={unescape}><PackageOpen />Unescape</Button>
          </div>
        )}
        {parsed.kind === "ok" && parsed.duplicates.length > 0 && (
          <Status kind="warn">
            Duplicate key {parsed.duplicates.slice(0, 3).map((d) => `"${d.key}" (line ${d.line})`).join(", ")}{parsed.duplicates.length > 3 ? ` and ${parsed.duplicates.length - 3} more` : ""}. Only the last value is kept.
          </Status>
        )}
        {parsed.kind === "ok" && parsed.unsafe > 0 && (
          <Status kind="warn">{plural(parsed.unsafe, "integer")} {parsed.unsafe === 1 ? "is" : "are"} larger than 2^53. This tool keeps every digit, but JSON.parse in JavaScript rounds them. Send such IDs as strings.</Status>
        )}
      </Pane>

      <Pane title="Output"
        actions={<>
          {mode !== "escape" && <Segmented size="sm" value={view} onChange={setView} options={[{ value: "text", label: "Text" }, { value: "tree", label: "Tree" }]} />}
          <DownloadButton size="sm" filename={mode === "escape" ? "escaped.txt" : mode === "minify" ? "minified.json" : "formatted.json"} data={() => output} mime="application/json" />
          <CopyButton size="sm" text={output} />
        </>}>
        <Row>
          <Segmented value={mode} onChange={setMode} options={[{ value: "format", label: "Format" }, { value: "minify", label: "Minify" }, { value: "escape", label: "Escape" }]} />
          {mode === "format" && (
            <Select aria-label="Indentation" value={indent} onChange={(e) => setIndent(e.target.value as Indent)}>
              <option value="2">2 spaces</option>
              <option value="4">4 spaces</option>
              <option value="tab">Tabs</option>
            </Select>
          )}
        </Row>
        <Row>
          <Checkbox checked={sortKeys} onChange={setSortKeys} label="Sort keys" />
          <Checkbox checked={expand} onChange={setExpand} label="Parse JSON inside strings" />
        </Row>
        {showTree ? (
          <div className="flex flex-col gap-2">
            <Row className="justify-end">
              <LinkButton onClick={() => setTree({ depth: 99, gen: tree.gen + 1 })}><ChevronsUpDown className="mr-1 inline size-3.5" />Expand all</LinkButton>
              <LinkButton onClick={() => setTree({ depth: 1, gen: tree.gen + 1 })}><ChevronsDownUp className="mr-1 inline size-3.5" />Collapse all</LinkButton>
            </Row>
            <JsonTree key={tree.gen} value={shaped.value} expandDepth={tree.depth} sortKeys={sortKeys} />
          </div>
        ) : (
          <CodeArea readOnly size="lg" value={output} aria-label="Formatted JSON" placeholder="The result appears here." wrap={mode === "format" ? "off" : "soft"}
            className={stale ? "opacity-60" : undefined} />
        )}
        {parsed.kind === "ok" && (
          <Status kind="ok">
            {mode === "escape" ? "Escaped as a JSON string literal. Paste it into code or inside another JSON value."
              : mode === "minify" ? `Minified: ${formatBytes(inSize)} → ${formatBytes(outSize)}${inSize > outSize ? ` (${Math.round((1 - outSize / inSize) * 100)}% smaller)` : ""}.`
              : `Formatted with ${indent === "tab" ? "tabs" : indent + " spaces"}${sortKeys ? ", keys sorted" : ""}.`}
            {shaped && shaped.count > 0 && ` Expanded ${plural(shaped.count, "JSON string")} inside values.`}
          </Status>
        )}
        {parsed.kind === "error" && <Status kind="err">Fix the error in the input to see the result.</Status>}
        <Figs items={[
          { label: "Size", value: parsed.kind === "ok" ? formatBytes(inSize) : "–" },
          { label: "Keys", value: stats ? stats.keys.toLocaleString("en-US") : "–" },
          { label: "Depth", value: stats ? stats.depth : "–" },
          { label: "Array items", value: stats ? stats.arrayItems.toLocaleString("en-US") : "–" },
        ]} />
        <Note>Numbers keep their exact text (<code>12.50</code> stays <code>12.50</code>, long IDs keep every digit). It all runs in your browser.</Note>
      </Pane>
    </Cols>
  );
}

export const jsonFormatter: ToolDef = {
  id: "json-formatter",
  cat: "data",
  name: "JSON formatter",
  desc: "Format, minify and validate JSON, with a tree view and clear errors.",
  keywords: "json format pretty print beautify minify validate lint escape unescape tree sort keys",
  icon: Braces,
  sample: { label: "JSON", text: JSON_SAMPLE },
  detect(text) {
    const t = text.trim();
    const a = t.charCodeAt(0) === 0xfeff ? t[1] : t[0];
    if (a === "{" || a === "[") {
      const v = tryJsonContainer(t);
      if (v !== undefined) return { score: 0.9, note: describeJson(v) + ": format or explore it" };
      if (t.length < 2_000_000 && /[}\]]$/.test(t) && (a === "[" ? /^\[\s*[[{"\d-]/.test(t) : /^\{\s*["'}\w]/.test(t))) {
        const u = unescapeJson(t);
        if (u) return { score: 0.85, note: "Escaped JSON: unescape and format it" };
        try { parseJson(t); } catch (e) {
          if (e instanceof JsonError) return { score: 0.5, note: `Looks like JSON, with an error on line ${e.line}` };
        }
      }
      return null;
    }
    if (a === '"' && /^"\s*[[{]\s*\\"/.test(t)) {
      const u = unescapeJson(t);
      if (u) return { score: 0.85, note: "Escaped JSON string: unescape and format it" };
    }
    return null;
  },
  component: JsonFormatter,
};

