/** XML formatter: pretty print, minify and validate XML, with a SOAP envelope summary. */
import { useDeferredValue, useMemo, useState } from "react";
import { FileCode } from "lucide-react";
import type { ToolDef, ToolProps } from "../../core/types";
import { useRecord } from "../../lib/history";
import { Badge, Checkbox, CodeArea, Cols, CopyButton, DownloadButton, Field, Figs, KV, LinkButton, Note, Pane, Row, Segmented, Select, Status } from "../../components/ui";
import { formatBytes } from "../../lib/bytes";
import { useStored } from "../../lib/store";
import { ErrorBlock, OpenFileButton } from "./shared";
import { byteSize } from "./text";
import { buildTree, formatXml, minifyXml, soapInfo, tokenize, validateXml, XmlError, xmlStats } from "./xml";

export const XML_SAMPLE = `<?xml version="1.0" encoding="UTF-8"?>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:acc="http://bank.example.com/core/account/v1"><soapenv:Header><acc:RequestHeader><acc:ChannelId>MOBILE</acc:ChannelId><acc:RequestId>3f2b9c1e-7a4d-4e8b-9f10-2c6d5e8a1b44</acc:RequestId></acc:RequestHeader></soapenv:Header><soapenv:Body><acc:GetBalanceResponse><!-- balances in minor units --><acc:Account number="000123456" currency="USD"><acc:Available>152050</acc:Available><acc:Ledger>160000</acc:Ledger><acc:Status>ACTIVE</acc:Status></acc:Account><acc:Remark><![CDATA[Holds: card pre-auth <POS-7781>]]></acc:Remark></acc:GetBalanceResponse></soapenv:Body></soapenv:Envelope>`;

type Indent = "2" | "4" | "tab";
const INDENTS: Record<Indent, string> = { "2": "  ", "4": "    ", tab: "\t" };

function XmlFormatter({ input }: ToolProps) {
  const [text, setText] = useState(() => input ?? XML_SAMPLE);
  useRecord(text);
  const [mode, setMode] = useState<"format" | "minify">("format");
  const [indent, setIndent] = useStored<Indent>("xml-indent", "2");
  const [wrapAttrs, setWrapAttrs] = useState(true);
  const [dropComments, setDropComments] = useState(false);
  const deferred = useDeferredValue(text);

  const parsed = useMemo(() => {
    if (!deferred.trim()) return null;
    try {
      const nodes = buildTree(tokenize(deferred));
      return { nodes, invalid: validateXml(deferred), error: null };
    } catch (e) {
      return { nodes: null, invalid: null, error: e instanceof XmlError ? e : new XmlError((e as Error).message, 1, 1) };
    }
  }, [deferred]);

  const output = useMemo(() => {
    if (!parsed?.nodes) return "";
    try {
      return mode === "minify" ? minifyXml(deferred, { removeComments: dropComments }) : formatXml(deferred, { indent: INDENTS[indent], wrapAttributes: wrapAttrs ? 110 : 0 });
    } catch { return ""; }
  }, [parsed, deferred, mode, indent, wrapAttrs, dropComments]);

  const stats = useMemo(() => (parsed?.nodes ? xmlStats(parsed.nodes) : null), [parsed]);
  const soap = useMemo(() => (parsed?.nodes ? soapInfo(parsed.nodes) : null), [parsed]);
  const problem = parsed?.error ?? parsed?.invalid ?? null;
  const inSize = useMemo(() => byteSize(deferred), [deferred]);

  return (
    <Cols>
      <Pane title="Input" actions={<OpenFileButton accept=".xml,.wsdl,.xsd,.svg,.config,text/xml,application/xml,text/plain" onText={(t) => setText(t)} />}>
        <Field label="XML" htmlFor="xml-in"
          action={<span className="flex items-center gap-1">
            <LinkButton onClick={() => setText(XML_SAMPLE)}>Sample</LinkButton>
            <LinkButton onClick={() => { setText(""); document.getElementById("xml-in")?.focus(); }}>Clear</LinkButton>
          </span>}>
          <CodeArea id="xml-in" size="lg" value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste XML or a SOAP envelope" />
        </Field>
        {!parsed && <Status>Paste XML to format and validate it.</Status>}
        {problem && <ErrorBlock text={deferred} error={problem} areaId="xml-in" prefix="Not valid XML. " />}
        {parsed && !problem && <Status kind="ok">Valid XML{soap ? `: a SOAP ${soap.version ?? ""} envelope`.replace("  ", " ") : ""}.</Status>}
        {soap && (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2 text-[13.5px] font-semibold">
              SOAP envelope
              {soap.version && <Badge kind="brand">SOAP {soap.version}</Badge>}
              {soap.fault ? <Badge kind="err">Fault</Badge> : <Badge kind="ok">No fault</Badge>}
            </div>
            <KV mono rows={[
              ...(soap.operation ? [["Operation", soap.operation] as [string, string]] : []),
              ...(soap.fault ? [["Fault code", soap.fault.code || "–"] as [string, string], ["Fault message", soap.fault.message || "–"] as [string, string]] : []),
              ["Header", soap.hasHeader ? "Present" : "None"],
            ]} />
          </div>
        )}
      </Pane>

      <Pane title="Output" actions={<>
        <DownloadButton size="sm" filename={mode === "minify" ? "minified.xml" : "formatted.xml"} mime="application/xml" data={() => output} />
        <CopyButton size="sm" text={output} />
      </>}>
        <Row>
          <Segmented value={mode} onChange={setMode} options={[{ value: "format", label: "Format" }, { value: "minify", label: "Minify" }]} />
          {mode === "format" && (
            <Select aria-label="Indentation" value={indent} onChange={(e) => setIndent(e.target.value as Indent)}>
              <option value="2">2 spaces</option>
              <option value="4">4 spaces</option>
              <option value="tab">Tabs</option>
            </Select>
          )}
          {mode === "format"
            ? <Checkbox checked={wrapAttrs} onChange={setWrapAttrs} label="One attribute per line in long tags" />
            : <Checkbox checked={dropComments} onChange={setDropComments} label="Remove comments" />}
        </Row>
        <CodeArea readOnly size="lg" wrap={mode === "format" ? "off" : "soft"} value={output} aria-label="Formatted XML" placeholder="The result appears here." />
        {output && parsed?.invalid && <Status kind="warn">Formatted anyway so you can see the structure. Fix the error before using it.</Status>}
        {output && !problem && (
          <Status kind="ok">{mode === "minify" ? `Minified: ${formatBytes(inSize)} → ${formatBytes(byteSize(output))}.` : `Formatted with ${indent === "tab" ? "tabs" : indent + " spaces"}.`}</Status>
        )}
        {parsed?.error && <Status kind="err">Fix the error in the input to see the result.</Status>}
        <Figs items={[
          { label: "Elements", value: stats ? stats.elements.toLocaleString("en-US") : "–" },
          { label: "Attributes", value: stats ? stats.attributes.toLocaleString("en-US") : "–" },
          { label: "Depth", value: stats ? stats.depth : "–" },
          { label: "Size", value: parsed ? formatBytes(inSize) : "–" },
        ]} />
        <Note>Comments, CDATA, processing instructions and entities are kept as written. Elements that hold only text stay on one line, and <code>xml:space="preserve"</code> is respected.</Note>
      </Pane>
    </Cols>
  );
}

export const xmlFormatter: ToolDef = {
  id: "xml-formatter",
  cat: "data",
  name: "XML formatter",
  desc: "Format, minify and validate XML and SOAP envelopes.",
  keywords: "xml format pretty print beautify minify validate soap envelope wsdl xsd svg lint",
  icon: FileCode,
  sample: { label: "SOAP XML", text: XML_SAMPLE },
  detect(text) {
    const t = text.trim().replace(/^﻿/, "");
    if (!/^<(\?xml|!--|!DOCTYPE|[A-Za-z_][\w:.-]*[\s>/])/i.test(t) || !t.endsWith(">")) return null;
    if (validateXml(t)) return null;
    try {
      const soap = soapInfo(buildTree(tokenize(t)));
      if (soap) return { score: 0.9, note: soap.fault ? `SOAP fault: ${soap.fault.message || soap.fault.code}` : `SOAP ${soap.version ?? ""} envelope${soap.operation ? ", " + soap.operation : ""}`.replace("  ", " ") };
    } catch { /* fall through */ }
    return { score: 0.9, note: "XML document: format and validate it" };
  },
  component: XmlFormatter,
};
