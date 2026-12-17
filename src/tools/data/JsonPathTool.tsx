/** JSONPath query: run a query on JSON and see the matching values and their paths. */
import { useDeferredValue, useMemo, useState } from "react";
import { Route } from "lucide-react";
import type { ToolDef, ToolProps } from "../../core/types";
import { useRecord } from "../../lib/history";
import { Checkbox, CodeArea, Cols, CopyButton, cx, DownloadButton, Field, KV, LinkButton, Note, Pane, Row, Segmented, Status, TextInput } from "../../components/ui";
import { describeJson, JsonError, parseJsonFast, stringifyJson, tryJsonContainer, type JsonValue } from "./json";
import { runQuery, suggestQueries } from "./jsonpath";
import { Chips, ErrorBlock, OpenFileButton } from "./shared";

export const JSONPATH_SAMPLE = `{
  "status": "success",
  "data": {
    "merchant": { "id": "M-2041", "name": "Coffee Corner" },
    "items": [
      { "id": 1, "reference": "INV-1001", "amount": 4.5, "currency": "USD", "status": "SUCCESS" },
      { "id": 2, "reference": "INV-1002", "amount": 18000, "currency": "KHR", "status": "SUCCESS" },
      { "id": 3, "reference": "INV-1003", "amount": 12.75, "currency": "USD", "status": "FAILED" },
      { "id": 4, "reference": "INV-1004", "amount": 32, "currency": "USD", "status": "SUCCESS" }
    ],
    "page": { "number": 1, "size": 20, "total": 4 }
  }
}`;

const SYNTAX: [string, string][] = [
  ["$", "The root of the document"],
  [".key  ['key']", "A child by name"],
  ["..key", "Every \"key\" at any depth"],
  ["[*]  .*", "Every item or value"],
  ["[0]  [-1:]", "First item, last item"],
  ["[0:3]", "A slice: items 0, 1 and 2"],
  ["[?(@.amount > 10)]", "Filter: @ is the current item"],
  ["[?(@.status == 'OK' && @.fee)]", "Combine with && and ||"],
];

const preview = (v: unknown): string => {
  const s = v === undefined ? "undefined" : JSON.stringify(v);
  return s.length > 80 ? s.slice(0, 80) + "…" : s;
};

function JsonPathTool({ input }: ToolProps) {
  const [text, setText] = useState(() => input ?? JSONPATH_SAMPLE);
  useRecord(text);
  const [query, setQuery] = useState(() => (input ? "$" : "$.data.items[?(@.amount > 10)]"));
  const [unwrap, setUnwrap] = useState(false);
  const [view, setView] = useState<"values" | "paths">("values");
  const deferred = useDeferredValue(text);
  const q = useDeferredValue(query);

  const doc = useMemo((): { value: JsonValue } | { error: JsonError } | null => {
    if (!deferred.trim()) return null;
    try { return { value: parseJsonFast(deferred) }; } catch (e) { return { error: e instanceof JsonError ? e : new JsonError((e as Error).message, deferred, 0) }; }
  }, [deferred]);
  const value = doc && "value" in doc ? doc.value : undefined;

  const examples = useMemo(() => {
    const base = ["$.data.items[*].id", "$..amount", "$.items[?(@.amount > 10)]"];
    return value !== undefined ? suggestQueries(value) : base;
  }, [value]);

  const result = useMemo(() => {
    if (value === undefined) return null;
    try { return { ok: true as const, ...runQuery(value, q) }; } catch (e) { return { ok: false as const, error: (e as Error).message.replace(/^jsonPath: /, "") }; }
  }, [value, q]);

  const output = useMemo(() => {
    if (!result?.ok) return "";
    const v = unwrap && result.values.length === 1 ? result.values[0] : result.values;
    return stringifyJson((v === undefined ? null : v) as JsonValue, { indent: "  " });
  }, [result, unwrap]);
  const pathsText = result?.ok ? result.paths.join("\n") : "";

  return (
    <Cols>
      <Pane title="Query">
        <Field label="JSONPath" htmlFor="jp-query">
          <TextInput id="jp-query" mono value={query} onChange={(e) => setQuery(e.target.value)} placeholder="$.data.items[*].id" />
        </Field>
        <Chips label="Try:" items={examples.map((e) => ({ value: e }))} onPick={setQuery} />
        <Field label="JSON" htmlFor="jp-json"
          action={<span className="flex items-center gap-1">
            <LinkButton onClick={() => { setText(JSONPATH_SAMPLE); setQuery("$.data.items[?(@.amount > 10)]"); }}>Sample</LinkButton>
            <LinkButton onClick={() => { setText(""); document.getElementById("jp-json")?.focus(); }}>Clear</LinkButton>
          </span>}>
          <CodeArea id="jp-json" size="lg" value={text} onChange={(e) => setText(e.target.value)} placeholder='Paste JSON, e.g. {"data": {"items": [...]}}' />
        </Field>
        {!doc && <Status>Paste the JSON to query.</Status>}
        {doc && "error" in doc && <ErrorBlock text={deferred} error={doc.error} areaId="jp-json" prefix="Not valid JSON. " />}
        {value !== undefined && <Status kind="ok">Valid JSON: {describeJson(value).replace(/^JSON /, "")}.</Status>}
        <Row><OpenFileButton accept=".json,application/json,text/plain" onText={(t) => setText(t)} /></Row>
        <details className="group rounded-xl border border-line bg-sunk/60 px-3.5 py-2.5 text-[13.5px]">
          <summary className="cursor-pointer select-none font-semibold text-ink">Syntax cheat sheet</summary>
          <div className="mt-3"><KV mono rows={SYNTAX.map(([k, v]) => [<code key={k} className="whitespace-pre text-ink">{k}</code>, <span className="font-sans text-muted">{v}</span>])} /></div>
        </details>
      </Pane>

      <Pane title="Result" actions={<>
        <Segmented size="sm" value={view} onChange={setView} options={[{ value: "values", label: "Values" }, { value: "paths", label: "Paths" }]} />
        <DownloadButton size="sm" filename={view === "values" ? "result.json" : "paths.txt"} data={() => (view === "values" ? output : pathsText)} mime={view === "values" ? "application/json" : "text/plain"} />
        <CopyButton size="sm" text={view === "values" ? output : pathsText} />
      </>}>
        {result?.ok && (
          <Status kind={result.values.length ? "ok" : "warn"}>
            {result.values.length ? `${result.values.length.toLocaleString("en-US")} ${result.values.length === 1 ? "match" : "matches"}.` : "No matches. Check the key names; they are case-sensitive."}
          </Status>
        )}
        {result && !result.ok && <Status kind="err">{result.error}</Status>}
        {view === "values" ? (
          <>
            <CodeArea readOnly size="lg" value={output} aria-label="Matching values" placeholder="Matching values appear here." />
            <Checkbox checked={unwrap} onChange={setUnwrap} label="Show a single match without the [ ] list" />
          </>
        ) : (
          <div className="max-h-[560px] min-h-56 overflow-auto rounded-xl border border-line bg-sunk">
            {!result?.ok || !result.paths.length ? <p className="p-3.5 text-[13.5px] text-muted">Matching paths appear here.</p> : (
              <ul className="m-0 list-none p-1.5">
                {result.paths.slice(0, 500).map((p, i) => (
                  <li key={i}>
                    <button type="button" onClick={() => setQuery(p)} title="Use this path as the query"
                      className={cx("flex w-full min-w-0 items-baseline gap-3 rounded-lg px-2.5 py-1.5 text-left font-mono text-[12.5px] transition hover:bg-surface")}>
                      <span className="shrink-0 text-indigo-700 dark:text-indigo-300">{p}</span>
                      <span className="min-w-0 truncate text-muted">{preview(result.values[i])}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {view === "paths" && result?.ok && result.paths.length > 500 && <Note>Showing the first 500 paths. Copy or download to get all {result.paths.length.toLocaleString("en-US")}.</Note>}
        <Note>{view === "paths" ? "Click a path to use it as the query." : "Results are always a list, because a query can match many values."} Filters run in a safe evaluator: no code from the query is executed.</Note>
      </Pane>
    </Cols>
  );
}

export const jsonPath: ToolDef = {
  id: "jsonpath",
  cat: "data",
  name: "JSONPath query",
  desc: "Query JSON with JSONPath and see the matching values and paths.",
  keywords: "jsonpath json path query filter select extract search jq xpath",
  icon: Route,
  detect(text) {
    const t = text.trim();
    if (t[0] !== "{" && t[0] !== "[" && t.charCodeAt(0) !== 0xfeff) return null;
    const v = tryJsonContainer(t);
    return v !== undefined ? { score: 0.3, note: describeJson(v) + ": query it with JSONPath" } : null;
  },
  component: JsonPathTool,
};
