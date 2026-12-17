import { useMemo, useState, type ReactNode } from "react";
import { ArrowDownUp, Link, Repeat, Search } from "lucide-react";
import type { ToolDef, ToolProps } from "../../core/types";
import { useRecord } from "../../lib/history";
import { Badge, Button, Checkbox, CodeArea, Cols, CopyButton, Field, Figs, KV, LinkButton, Note, Pane, Row, Segmented, Stack, Status } from "../../components/ui";
import { plural } from "../../lib/bytes";
import { useStored } from "../../lib/store";
import { decodeFully, findPercentError, hasEscapes, paramsToObject, parseUrl, tryDecode, urlDecode, urlEncode, type Param, type UrlMode } from "./url";
import { detectUrl, SAMPLE_URL } from "./detect";


type Dir = "encode" | "decode";

const MODES: { value: UrlMode; label: string }[] = [
  { value: "component", label: "Component" },
  { value: "full", label: "Full URL" },
  { value: "form", label: "Form (+)" },
];

const MODE_HELP: Record<UrlMode, string> = {
  component: "For one query value or path segment: every reserved character is escaped. Same as encodeURIComponent.",
  full: "For a whole URL: keeps : / ? & = # so the link still works. Same as encodeURI.",
  form: "HTML form style (application/x-www-form-urlencoded): spaces become +. Same as Java URLEncoder.encode(s, UTF_8) and URLSearchParams.",
};

function UrlEncode({ input }: ToolProps) {
  const [text, setText] = useState(() => input ?? SAMPLE_URL);
  useRecord(text);
  const [dir, setDir] = useState<Dir>(() => (input == null || hasEscapes(input) ? "decode" : "encode"));
  const [mode, setMode] = useStored<UrlMode>("url-mode", "component");
  const [strict, setStrict] = useStored("url-strict", false);

  const result = useMemo((): { out: string; error: string | null } => {
    if (!text) return { out: "", error: null };
    try {
      return { out: dir === "encode" ? urlEncode(text, mode, strict) : urlDecode(text, mode), error: null };
    } catch (e) { return { out: "", error: (e as Error).message }; }
  }, [text, dir, mode, strict]);

  const escapesIn = useMemo(() => (text.match(/%[0-9a-fA-F]{2}/g) || []).length, [text]);
  const stillEncoded = dir === "decode" && !result.error && hasEscapes(result.out) && result.out !== text;
  const more = useMemo(() => (stillEncoded ? decodeFully(result.out, mode) : null), [stillEncoded, result.out, mode]);

  // Parse the input as a URL; if it is a fully encoded URL, parse the decoded one.
  const url = useMemo(() => parseUrl(text) ?? (dir === "decode" && result.out ? parseUrl(result.out) : null), [text, dir, result.out]);
  const decodeWarning = dir === "encode" && escapesIn > 0 && !findPercentError(text);

  const swap = () => {
    if (!result.out) return;
    setText(result.out);
    setDir(dir === "encode" ? "decode" : "encode");
  };

  return (
    <Stack>
      <Cols>
        <Pane title="Input">
          <Row>
            <Segmented value={dir} onChange={setDir} options={[{ value: "decode", label: "Decode" }, { value: "encode", label: "Encode" }]} />
            <Segmented value={mode} onChange={setMode} options={MODES} />
          </Row>
          <Field label={dir === "encode" ? "Text to encode" : "Text to decode"} htmlFor="url-in"
            action={<span className="flex gap-1">
              <LinkButton onClick={() => { setText(SAMPLE_URL); setDir("decode"); }}>Example</LinkButton>
              <LinkButton onClick={() => setText("")}>Clear</LinkButton>
            </span>}>
            <CodeArea id="url-in" size="md" value={text} onChange={(e) => setText(e.target.value)}
              placeholder={dir === "encode" ? "Type text or a URL to encode" : "Paste a URL or percent-encoded text, e.g. name%3DDara%20Sok"} />
          </Field>
          {mode === "component" && dir === "encode" && (
            <Checkbox checked={strict} onChange={setStrict} label={<>Also escape <code className="font-mono text-[12.5px]">! ' ( ) *</code> (strict RFC 3986)</>} />
          )}
          <Note>{MODE_HELP[mode]}</Note>
        </Pane>

        <Pane title={dir === "encode" ? "Encoded" : "Decoded"}
          actions={<>
            <Button onClick={swap} disabled={!result.out}><ArrowDownUp />Use as input</Button>
            <CopyButton text={result.out} />
          </>}>
          <CodeArea readOnly size="md" value={result.out} aria-label={dir === "encode" ? "Encoded output" : "Decoded output"}
            placeholder={dir === "encode" ? "The encoded text appears here." : "The decoded text appears here."} />
          {!text ? <Status>{dir === "encode" ? "Type something to encode." : "Paste something to decode."}</Status>
            : result.error ? <Status kind="err">{result.error}</Status>
            : stillEncoded && more ? (
              <div className="flex flex-col gap-2.5 rounded-xl border border-amber-300/60 bg-amber-50 p-3 dark:border-amber-400/25 dark:bg-amber-500/10">
                <Status kind="warn">The result still contains escapes like {result.out.match(/%[0-9a-fA-F]{2}/)![0]}. The text was probably encoded {more.rounds + 1 > 2 ? `${more.rounds + 1} times` : "twice"}.</Status>
                <Row>
                  <Button size="sm" onClick={() => setText(result.out)}><Repeat />Decode again</Button>
                  {more.rounds > 1 && <Button size="sm" onClick={() => setText(more.text)}>Decode fully ({more.rounds} more times)</Button>}
                </Row>
              </div>
            )
            : dir === "decode" ? <Status kind="ok">{escapesIn ? `Decoded ${plural(escapesIn, "escape")}.` : "Nothing to decode: the text has no % escapes."}{mode === "form" && text.includes("+") ? " Plus signs became spaces." : ""}</Status>
            : <Status kind="ok">{result.out === text ? "Nothing needed escaping." : `Encoded, ${plural(result.out.length - text.length, "character")} longer.`}</Status>}
          {decodeWarning && <Status kind="warn">The input already contains % escapes. Encoding again will double-encode them (% becomes %25). Did you mean Decode?</Status>}
          <Figs items={[
            { label: "Input", value: plural(text.length, "char") },
            { label: "Output", value: plural(result.out.length, "char") },
            { label: "Escapes in input", value: escapesIn.toLocaleString("en-US") },
          ]} />
        </Pane>
      </Cols>

      {url && <UrlParts url={url} onInspect={(v) => { setText(v); setDir("decode"); window.scrollTo({ top: 0, behavior: "smooth" }); }} />}
    </Stack>
  );
}

function UrlParts({ url, onInspect }: { url: NonNullable<ReturnType<typeof parseUrl>>; onInspect: (v: string) => void }) {
  const path = tryDecode(url.pathname);
  const rows: [string, ReactNode][] = [
    ["Protocol", url.protocol.replace(/:$/, "")],
    ["Host", url.hostname || <span className="text-muted">none</span>],
    ["Port", url.port || (url.defaultPort ? <span className="text-muted">{url.defaultPort} (default)</span> : <span className="text-muted">none</span>)],
  ];
  if (url.username) rows.push(["User", <>{url.username}{url.password && <span className="text-muted"> (password set)</span>}</>]);
  rows.push(["Path", path !== url.pathname ? <>{path}<span className="mt-1 block text-[12px] text-muted">raw: {url.pathname}</span></> : url.pathname]);
  if (url.search) rows.push(["Query", <span className="text-muted">{url.search.length > 600 ? url.search.slice(0, 600) + "…" : url.search}</span>]);
  if (url.hash) rows.push(["Hash", tryDecode(url.hash)]);
  if (url.origin) rows.push(["Origin", url.origin]);

  return (
    <Pane title={<span className="flex items-center gap-2">URL parts <Badge kind="brand">{plural(url.params.length, "parameter")}</Badge></span>}
      actions={<CopyButton variant="secondary" label="Copy as JSON" text={() => JSON.stringify({
        protocol: url.protocol.replace(/:$/, ""), host: url.hostname, port: url.port || url.defaultPort, path,
        query: paramsToObject(url.params), hash: url.hash || undefined,
      }, null, 2)} />}>
      <KV mono rows={rows} />
      <ParamTable title="Query parameters" params={url.params} onInspect={onInspect} />
      {url.hashParams.length > 0 && <ParamTable title="Parameters in the hash" params={url.hashParams} onInspect={onInspect} />}
      <Note>Names and values are shown decoded. In a query string, + means a space. Repeated names are kept in order; most servers read them as a list.</Note>
    </Pane>
  );
}

function ParamTable({ title, params, onInspect }: { title: string; params: Param[]; onInspect: (v: string) => void }) {
  if (!params.length) return <Status>No query parameters.</Status>;
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-[13.5px] font-semibold">{title}</h3>
      <ul className="m-0 list-none overflow-hidden rounded-xl border border-line p-0 text-[13.5px]">
        <li aria-hidden="true" className="hidden grid-cols-[1.5rem_minmax(7rem,16rem)_minmax(0,1fr)_auto] gap-x-3 border-b border-line bg-sunk px-3 py-2 text-[12px] font-semibold text-muted sm:grid">
          <span>#</span><span>Name</span><span>Value</span><span />
        </li>
        {params.map((p, i) => {
          const nested = /^[a-z][a-z0-9+.-]*:\/\//i.test(p.value) || hasEscapes(p.value);
          return (
            <li key={i} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1 border-b border-line px-3 py-2 last:border-0 even:bg-sunk/60 sm:grid-cols-[1.5rem_minmax(7rem,16rem)_minmax(0,1fr)_auto]">
              <span className="hidden pt-1 text-faint tabular-nums sm:block">{i + 1}</span>
              <span className="pt-1 font-mono text-[12.5px] font-semibold break-all">
                {p.name || <span className="font-sans font-normal text-faint">(empty name)</span>}
                {p.count > 1 && <span className="ml-2 align-middle"><Badge kind="warn">{p.nth} of {p.count}</Badge></span>}
              </span>
              <span className="col-start-1 pt-1 font-mono text-[12.5px] break-all sm:col-start-auto sm:pt-1">
                {p.value === "" ? <span className="font-sans text-faint">(empty)</span> : p.value}
              </span>
              <span className="col-start-2 row-span-2 row-start-1 flex justify-end gap-1 sm:col-start-auto sm:row-span-1 sm:row-start-auto">
                {nested && <Button size="sm" variant="ghost" onClick={() => onInspect(p.value)} title="Open this value in the decoder" aria-label={`Inspect ${p.name}`}><Search /></Button>}
                <CopyButton size="sm" variant="secondary" text={p.value} />
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export const urlEncodeTool: ToolDef = {
  id: "url-encode",
  cat: "encoding",
  name: "URL encode & parse",
  desc: "Percent-encode or decode text, and split a URL into its parts and query parameters.",
  keywords: "url uri percent encode decode encodeURIComponent query string parameters urlencoded form parse callback redirect",
  icon: Link,
  sample: { label: "Callback URL", text: SAMPLE_URL },
  detect: detectUrl,
  component: UrlEncode,
};
