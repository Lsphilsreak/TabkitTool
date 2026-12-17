/** Convert between JSON, YAML, XML and CSV in any direction. */
import { useDeferredValue, useMemo, useState } from "react";
import Papa from "papaparse";
import { ArrowLeftRight } from "lucide-react";
import type { ToolDef, ToolProps } from "../../core/types";
import { useRecord } from "../../lib/history";
import { Button, Checkbox, CodeArea, Cols, CopyButton, DownloadButton, Field, LinkButton, Note, Pane, Row, Segmented, Select, Status, TextInput } from "../../components/ui";
import { formatBytes, plural } from "../../lib/bytes";
import { useStored } from "../../lib/store";
import { convert, ConvertError, FORMATS, guessFormat, looksLikeCsv, looksLikeXml, looksLikeYaml, type ConvertOptions, type Fmt } from "./convert";
import { describeJson, tryJsonContainer } from "./json";
import { ErrorBlock, OpenFileButton } from "./shared";
import { byteSize } from "./text";

export const CONVERT_SAMPLES: Record<Fmt, string> = {
  json: `{
  "transactions": [
    { "id": "TXN-1001", "amount": 25.5, "currency": "USD", "status": "SUCCESS", "payer": { "name": "Sok Dara", "phone": "+85512345678" } },
    { "id": "TXN-1002", "amount": 40000, "currency": "KHR", "status": "PENDING", "payer": { "name": "Chan Sophea", "phone": "+85598765432" } },
    { "id": "TXN-1003", "amount": 12.75, "currency": "USD", "status": "FAILED", "payer": { "name": "Lim Visal", "phone": "+85511223344" } }
  ]
}`,
  yaml: `server:
  port: 8080
  servlet:
    context-path: /api
spring:
  application:
    name: payment-service
  datasource:
    url: jdbc:postgresql://localhost:5432/payments
    username: payment_app
    hikari:
      maximum-pool-size: 10
khqr:
  merchant-name: Coffee Corner
  currencies:
    - USD
    - KHR
  timeout-seconds: 30
`,
  xml: `<?xml version="1.0" encoding="UTF-8"?>
<transactions>
  <transaction id="TXN-1001" status="SUCCESS">
    <amount currency="USD">25.50</amount>
    <payer>Sok Dara</payer>
  </transaction>
  <transaction id="TXN-1002" status="PENDING">
    <amount currency="KHR">40000</amount>
    <payer>Chan Sophea</payer>
  </transaction>
</transactions>`,
  csv: `id,amount,currency,status,payer.name,payer.phone
TXN-1001,25.5,USD,SUCCESS,Sok Dara,+85512345678
TXN-1002,40000,KHR,PENDING,Chan Sophea,+85598765432
TXN-1003,12.75,USD,FAILED,Lim Visal,+85511223344`,
};

const LABEL: Record<Fmt, string> = { json: "JSON", yaml: "YAML", xml: "XML", csv: "CSV" };
const OPTIONS = FORMATS.map((f) => ({ value: f.value, label: f.label }));

function CsvTable({ csv, delimiter }: { csv: string; delimiter: string }) {
  const rows = useMemo(() => Papa.parse<string[]>(csv, { delimiter, skipEmptyLines: true }).data, [csv, delimiter]);
  const [head, ...body] = rows;
  if (!head) return null;
  const shown = body.slice(0, 200);
  return (
    <div className="flex flex-col gap-1.5">
      <div className="max-h-[560px] min-h-56 overflow-auto rounded-xl border border-line">
        <table className="w-full border-collapse text-[13px]">
          <thead className="sticky top-0 bg-sunk">
            <tr>{head.map((h, i) => <th key={i} className="whitespace-nowrap border-b border-line px-3 py-2 text-left font-semibold text-muted">{h}</th>)}</tr>
          </thead>
          <tbody>
            {shown.map((r, i) => (
              <tr key={i} className="border-b border-line last:border-0 even:bg-sunk/60">
                {head.map((_, j) => <td key={j} className="max-w-72 truncate whitespace-nowrap px-3 py-1.5 font-mono text-[12.5px]" title={r[j]}>{r[j]}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {body.length > shown.length && <Note>Showing the first 200 of {plural(body.length, "row")}. Copy or download to get all of them.</Note>}
    </div>
  );
}

function JsonConverter({ input }: ToolProps) {
  const initialFrom = (input && guessFormat(input)) || "json";
  const [from, setFrom] = useState<Fmt>(initialFrom);
  const [to, setTo] = useState<Fmt>(initialFrom === "json" ? "yaml" : "json");
  const [text, setText] = useState(() => input ?? CONVERT_SAMPLES.json);
  useRecord(text);
  const [indent, setIndent] = useStored("convert-indent", 2);
  const [delimiter, setDelimiter] = useState<ConvertOptions["delimiter"]>("auto");
  const [typed, setTyped] = useState(true);
  const [nest, setNest] = useState(true);
  const [xmlRoot, setXmlRoot] = useState("root");
  const [xmlDeclaration, setXmlDeclaration] = useState(true);
  const [csvView, setCsvView] = useState<"text" | "table">("text");
  const deferred = useDeferredValue(text);

  const opts: ConvertOptions = { indent, delimiter, typed, nest, xmlRoot: xmlRoot.trim() || "root", xmlDeclaration };
  const result = useMemo(() => {
    if (!deferred.trim()) return null;
    try { return { ok: true as const, ...convert(deferred, from, to, opts) }; }
    catch (e) { return { ok: false as const, error: e instanceof ConvertError ? e : new ConvertError((e as Error).message) }; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deferred, from, to, indent, delimiter, typed, nest, xmlRoot, xmlDeclaration]);

  const output = result?.ok ? result.text : "";
  // Suggest another input format when the text clearly is one (or when reading it failed).
  const guess = useMemo(() => {
    if (!result) return null;
    const g = guessFormat(deferred);
    if (!g || g === from) return null;
    if (!result.ok) return g;
    return g === "xml" || (g === "json" && from !== "yaml") ? g : null;
  }, [result, deferred, from]);
  const outDelim = delimiter === "auto" ? "," : delimiter;
  const fmt = FORMATS.find((f) => f.value === to)!;

  const swap = () => {
    if (result?.ok && output) setText(output);
    setFrom(to);
    setTo(from);
  };
  const pickFrom = (f: Fmt) => {
    // Load the matching sample when the input is still an untouched sample.
    if (Object.values(CONVERT_SAMPLES).includes(text)) setText(CONVERT_SAMPLES[f]);
    setFrom(f);
    if (f === to) setTo(f === "json" ? "yaml" : "json");
  };

  return (
    <Cols>
      <Pane title="Input" actions={<>
        <Segmented size="sm" value={from} onChange={pickFrom} options={OPTIONS} />
        <Button size="sm" onClick={swap} aria-label="Swap input and output formats" title="Swap: use the output as the new input"><ArrowLeftRight />Swap</Button>
      </>}>
        <Field label={`${LABEL[from]} input`} htmlFor="conv-in"
          action={<span className="flex items-center gap-1">
            <LinkButton onClick={() => setText(CONVERT_SAMPLES[from])}>Sample</LinkButton>
            <LinkButton onClick={() => { setText(""); document.getElementById("conv-in")?.focus(); }}>Clear</LinkButton>
          </span>}>
          <CodeArea id="conv-in" size="lg" wrap="off" value={text} onChange={(e) => setText(e.target.value)}
            placeholder={`Paste ${LABEL[from]} here`} />
        </Field>
        {!result && <Status>Paste {LABEL[from]} to convert it.</Status>}
        {result && !result.ok && (
          result.error.line ? <ErrorBlock text={deferred} error={{ message: result.error.message, line: result.error.line, col: result.error.col ?? 1 }} areaId="conv-in" prefix={`Not valid ${LABEL[from]}. `} />
            : <Status kind="err">{result.error.message}</Status>
        )}
        {guess && guess !== from && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-500/25 bg-indigo-500/[.06] px-3.5 py-2.5">
            <Status kind="info">This looks like {LABEL[guess]}.</Status>
            <Button size="sm" variant="primary" onClick={() => { setFrom(guess); if (guess === to) setTo(guess === "json" ? "yaml" : "json"); }}>Read as {LABEL[guess]}</Button>
          </div>
        )}
        <Row>
          <OpenFileButton accept=".json,.yaml,.yml,.xml,.csv,.tsv,.txt" onText={(t, name) => {
            const ext = name.split(".").pop()?.toLowerCase();
            const f: Fmt | null = ext === "yml" || ext === "yaml" ? "yaml" : ext === "json" ? "json" : ext === "xml" ? "xml" : ext === "csv" || ext === "tsv" ? "csv" : guessFormat(t);
            setText(t);
            if (f) { setFrom(f); if (f === to) setTo(f === "json" ? "yaml" : "json"); }
          }} />
          {(from === "csv" || to === "csv") && (
            <Select aria-label="CSV delimiter" value={delimiter} onChange={(e) => setDelimiter(e.target.value as ConvertOptions["delimiter"])}>
              <option value="auto">{from === "csv" ? "Delimiter: detect" : "Delimiter: comma"}</option>
              <option value=",">Comma ,</option>
              <option value=";">Semicolon ;</option>
              <option value={"\t"}>Tab</option>
            </Select>
          )}
        </Row>
        {(from === "csv" || from === "xml") && (
          <Row>
            <Checkbox checked={typed} onChange={setTyped} label="Detect numbers and booleans" />
            {from === "csv" && <Checkbox checked={nest} onChange={setNest} label="Nest dot columns (payer.name)" />}
          </Row>
        )}
        <Note>
          {from === "csv" ? "The first row is the header. Values like 0123 or +855… stay text so leading zeros are kept."
            : from === "xml" ? <>Attributes become <code>@_name</code> keys. Text next to attributes becomes <code>#text</code>. Comments are dropped.</>
            : from === "yaml" ? "Anchors and aliases are resolved. Several documents separated by --- become a list."
            : "Strict JSON: no comments or trailing commas."}
        </Note>
      </Pane>

      <Pane title="Output" actions={<>
        <Segmented size="sm" value={to} onChange={setTo} options={OPTIONS} />
      </>}>
        <Row>
          {to !== "csv" && (
            <Select aria-label="Indentation" value={String(indent)} onChange={(e) => setIndent(Number(e.target.value))}>
              <option value="2">2 spaces</option>
              <option value="4">4 spaces</option>
            </Select>
          )}
          {to === "xml" && (
            <>
              <label className="flex items-center gap-2 text-[14px]">
                <span className="text-muted">Root</span>
                <TextInput aria-label="Root element name" mono className="h-10 w-28" value={xmlRoot} onChange={(e) => setXmlRoot(e.target.value)} />
              </label>
              <Checkbox checked={xmlDeclaration} onChange={setXmlDeclaration} label="XML declaration" />
            </>
          )}
          {to === "csv" && <Segmented size="sm" value={csvView} onChange={setCsvView} options={[{ value: "text", label: "Text" }, { value: "table", label: "Table" }]} />}
          <span className="ml-auto flex gap-2">
            <DownloadButton size="sm" filename={`converted.${fmt.ext}`} mime={fmt.mime} data={() => output} />
            <CopyButton size="sm" text={output} />
          </span>
        </Row>
        {to === "csv" && csvView === "table" && output
          ? <CsvTable csv={output} delimiter={outDelim} />
          : <CodeArea readOnly size="lg" wrap="off" value={output} aria-label={`${LABEL[to]} output`} placeholder="The result appears here." />}
        {result?.ok && (
          <Status kind="ok">Converted {LABEL[from]} to {LABEL[to]}: {formatBytes(byteSize(deferred))} → {formatBytes(byteSize(output))}.</Status>
        )}
        {result?.ok && result.notes.map((n) => <Status key={n} kind="warn">{n}</Status>)}
        {result && !result.ok && <Status kind="err">{to === "csv" && !result.error.line ? "Cannot write CSV." : `Fix the ${LABEL[from]} input to see the result.`}</Status>}
        {to === "csv" && <Note>CSV is a table, so it needs a list of records. Nested objects become dot columns and lists become numbered columns (items.0.id), which convert back to the same JSON.</Note>}
        {to === "xml" && <Note>Keys starting with <code>@_</code> become attributes. Lists become repeated elements.</Note>}
      </Pane>
    </Cols>
  );
}

export const jsonConverter: ToolDef = {
  id: "json-converter",
  cat: "data",
  name: "JSON converter",
  desc: "Convert between JSON, YAML, XML and CSV in any direction.",
  keywords: "json yaml yml xml csv tsv convert converter transform table spreadsheet excel",
  icon: ArrowLeftRight,
  sample: { label: "YAML", text: CONVERT_SAMPLES.yaml },
  detect(text) {
    const t = text.trim();
    if (!t) return null;
    const a = t.charCodeAt(0) === 0xfeff ? t[1] : t[0];
    if (a === "{" || a === "[") {
      const v = tryJsonContainer(t);
      return v !== undefined ? { score: 0.35, note: describeJson(v) + ": convert to YAML, XML or CSV" } : null;
    }
    if (a === "<") return looksLikeXml(t) ? { score: 0.35, note: "XML: convert it to JSON, YAML or CSV" } : null;
    const csv = looksLikeCsv(t);
    if (csv) return { score: 0.6, note: `CSV, ${csv.columns} columns and ${plural(csv.rows, "row")}: convert to JSON` };
    if (looksLikeYaml(t)) return { score: 0.6, note: "YAML: convert it to JSON" };
    return null;
  },
  component: JsonConverter,
};

