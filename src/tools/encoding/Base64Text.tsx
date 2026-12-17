import { useMemo, useState } from "react";
import { ArrowLeftRight, Type } from "lucide-react";
import type { ToolDef, ToolProps } from "../../core/types";
import { useRecord } from "../../lib/history";
import { useApp } from "../../core/app";
import { Badge, Button, Checkbox, CodeArea, Cols, CopyButton, DownloadButton, Figs, LinkButton, Note, Output, Pane, Row, Segmented, Status } from "../../components/ui";
import { formatBytes, plural } from "../../lib/bytes";
import { useStored } from "../../lib/store";
import { hexDump, type B64Info, type B64Options } from "./b64";
import { base64ToText, charsetLabel, CHARSETS, splitLines, textToBase64, type Charset } from "./b64text";
import { decodePrintable, detectText, SAMPLE_B64_TEXT } from "./detect";
import { sniff } from "./sniff";
import { clip, clipNote } from "./shared";

const SAMPLE_TEXT = "Merchant: Coffee Corner\nAmount: 4.50 USD\nសូមអរគុណ (thank you)";

type Mode = "encode" | "decode";

interface Result {
  out: string;
  /** Input bytes (encode) or decoded bytes (decode). */
  bytes: number;
  error: string | null;
  /** One-value decode only: alphabet details and the raw bytes when they are not text. */
  info: B64Info | null;
  binary: Uint8Array | null;
  /** Lines mode: line number and message for each line that failed. */
  lineErrors: { line: number; message: string }[];
  lineCount: number;
}

const blank: Result = { out: "", bytes: 0, error: null, info: null, binary: null, lineErrors: [], lineCount: 0 };

function convert(mode: Mode, input: string, charset: Charset, opts: B64Options, lines: boolean): Result {
  const one = (v: string): { out: string; bytes: number; info: B64Info | null; binary: Uint8Array | null } => {
    if (mode === "encode") {
      const out = textToBase64(v, charset, opts);
      return { out, bytes: Math.floor((out.replace(/[\s=]/g, "").length * 3) / 4), info: null, binary: null };
    }
    const r = base64ToText(v, charset);
    return { out: r.text ?? "", bytes: r.bytes.length, info: r.info, binary: r.text == null ? r.bytes : null };
  };
  if (mode === "decode" ? !input.trim() : !input) return blank;
  if (!lines) {
    try { return { ...blank, ...one(input) }; } catch (e) { return { ...blank, error: (e as Error).message }; }
  }
  const outs: string[] = [];
  const lineErrors: Result["lineErrors"] = [];
  let bytes = 0;
  const list = splitLines(input);
  list.forEach((l, i) => {
    try {
      const r = one(l);
      bytes += r.bytes;
      if (r.binary) { lineErrors.push({ line: i + 1, message: `not ${charsetLabel(charset)} text` }); outs.push(""); }
      else outs.push(r.out);
    } catch (e) {
      lineErrors.push({ line: i + 1, message: (e as Error).message });
      outs.push("");
    }
  });
  return { ...blank, out: outs.join("\n"), bytes, lineErrors, lineCount: list.length };
}

function isJson(s: string): boolean {
  const t = s.trim();
  if (!/^[[{]/.test(t) || t.length > 2_000_000) return false;
  try { JSON.parse(t); return true; } catch { return false; }
}

function Base64Text({ input }: ToolProps) {
  const fromB64 = input != null && decodePrintable(input) != null;
  const [storedMode, setStoredMode] = useStored<Mode>("b64-text-mode", "encode");
  const [mode, setModeState] = useState<Mode>(input == null ? storedMode : fromB64 ? "decode" : "encode");
  const [textIn, setTextIn] = useState(() => (input != null && !fromB64 ? input : SAMPLE_TEXT));
  const [b64In, setB64In] = useState(() => (fromB64 ? input!.trim() : SAMPLE_B64_TEXT));
  useRecord(mode === "encode" ? textIn : b64In);
  const [charset, setCharset] = useStored<Charset>("b64-text-charset", "utf-8");
  const [opts, setOpts] = useStored<B64Options>("b64-text-opts", { urlSafe: false, noPad: false, wrap: false });
  const [lines, setLines] = useStored<boolean>("b64-text-lines", false);
  const { openTool } = useApp();

  const enc = mode === "encode";
  const value = enc ? textIn : b64In;
  const setValue = enc ? setTextIn : setB64In;
  const setMode = (m: Mode) => { setModeState(m); setStoredMode(m); };

  const r = useMemo(() => convert(mode, value, charset, opts, lines), [mode, value, charset, opts, lines]);

  const canSwap = !!r.out && !r.error && !r.binary && !r.lineErrors.length;
  const swap = () => {
    if (!canSwap) return;
    if (enc) setB64In(r.out); else setTextIn(r.out);
    setMode(enc ? "decode" : "encode");
  };

  const view = clip(r.out);
  const type = r.binary ? sniff(r.binary) : null;
  const nested = !enc && !lines && r.out ? decodePrintable(r.out) : null;
  const json = !enc && !lines && isJson(r.out);
  const inName = enc ? "Text" : "Base64";
  const outName = enc ? "Base64" : "Text";

  let inStatus;
  if (r.error) inStatus = <Status kind="err">{r.error}</Status>;
  else if (lines && r.lineCount) {
    inStatus = (
      <Status kind={r.lineErrors.length ? "warn" : "ok"}>
        {r.lineErrors.length
          ? `${plural(r.lineErrors.length, "line")} could not be converted: ${r.lineErrors.slice(0, 3).map((x) => `line ${x.line} (${x.message})`).join("; ")}${r.lineErrors.length > 3 ? "; …" : ""}`
          : `${enc ? "Encoded" : "Decoded"} ${plural(r.lineCount, "line")}.`}
      </Status>
    );
  } else if (!enc && r.info) {
    inStatus = (
      <Row className="gap-x-2">
        <Status kind="ok">Valid Base64</Status>
        <Badge>{r.info.urlSafe ? "URL-safe alphabet" : "Standard alphabet"}</Badge>
        {r.info.unpadded && <Badge>No padding</Badge>}
        {r.info.whitespace && <Badge>Had line breaks</Badge>}
        {r.info.dataUri !== null && <Badge>data: URI</Badge>}
      </Row>
    );
  } else if (enc && value) inStatus = <Status kind="ok">{plural(r.bytes, "byte")} as {charsetLabel(charset)}.</Status>;
  else inStatus = <Status>{enc ? "Type or paste text. The Base64 appears on the right as you type." : "Paste Base64. The text appears on the right as you type."}</Status>;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <Segmented value={mode} onChange={setMode} options={[
          { value: "encode", label: <>Encode <span className="font-normal text-faint">text → Base64</span></> },
          { value: "decode", label: <>Decode <span className="font-normal text-faint">Base64 → text</span></> },
        ]} />
        <Button onClick={swap} disabled={!canSwap} title="Put the result in the input and switch direction">
          <ArrowLeftRight />Swap
        </Button>
        <span className="ml-auto flex items-center gap-2 text-[13px] font-medium text-muted">
          Character set
          <Segmented size="sm" value={charset} onChange={setCharset} options={CHARSETS} />
        </span>
      </div>

      <Cols>
        <Pane title={inName} actions={<>
          <LinkButton onClick={() => setValue(enc ? SAMPLE_TEXT : SAMPLE_B64_TEXT)}>Example</LinkButton>
          <LinkButton onClick={() => setValue("")}>Clear</LinkButton>
        </>}>
          <CodeArea key={mode} aria-label={enc ? "Text to encode" : "Base64 to decode"} size="lg" value={value} autoFocus
            onChange={(e) => setValue(e.target.value)}
            placeholder={lines ? `Paste ${enc ? "values" : "Base64 values"}, one per line`
              : enc ? "Type or paste text to encode" : "Paste Base64 to decode: standard or URL-safe, padding optional"} />
          {inStatus}
          <Checkbox checked={lines} onChange={setLines} label={`One value per line (${enc ? "encode" : "decode"} each line on its own)`} />
          <Note>
            {enc
              ? <>UTF-8 gives the same bytes as <code>getBytes(UTF_8)</code> in Java and <code>toByteArray()</code> in Kotlin.</>
              : <>Accepts standard and URL-safe Base64, with or without <code>=</code> padding, line breaks or a <code>data:</code> prefix.</>}
          </Note>
        </Pane>

        <Pane title={outName} actions={<>
          <CopyButton text={r.out} label={`Copy ${outName.toLowerCase() === "base64" ? "Base64" : "text"}`} />
          <DownloadButton filename={enc ? "encoded.b64.txt" : "decoded.txt"} mime="text/plain;charset=utf-8" data={() => r.out} label="Save" />
        </>}>
          {r.binary ? (
            <>
              <Status kind="warn">
                The decoded {plural(r.binary.length, "byte")} are not {charsetLabel(charset)} text
                {type && type.ext !== "bin" ? `: they look like a ${type.label}` : ""}. Try another character set, or see the bytes below.
              </Status>
              <Row className="gap-x-1">
                {type?.kind === "image" && <LinkButton onClick={() => openTool("base64-image", b64In)}>Open in Base64 to image</LinkButton>}
                <LinkButton onClick={() => openTool("base64-file", b64In)}>Save as a file</LinkButton>
              </Row>
              <Output wrap={false} className="text-[11px]">{hexDump(r.binary, 512)}{r.binary.length > 512 ? `\n… ${plural(r.binary.length - 512, "more byte")}` : ""}</Output>
            </>
          ) : (
            <>
              <CodeArea aria-label={enc ? "Base64 result" : "Decoded text"} size="lg" readOnly value={view.text}
                placeholder={enc ? "The Base64 appears here" : "The decoded text appears here"} />
              {view.clipped && <Note>{clipNote(r.out.length)}</Note>}
            </>
          )}
          {enc && (
            <Row>
              <Checkbox checked={!!opts.urlSafe} onChange={(v) => setOpts({ ...opts, urlSafe: v })} label="URL-safe (- _)" />
              <Checkbox checked={!!opts.noPad} onChange={(v) => setOpts({ ...opts, noPad: v })} label="No padding" />
              <Checkbox checked={!!opts.wrap} onChange={(v) => setOpts({ ...opts, wrap: v })} label="Wrap at 76 (MIME)" />
            </Row>
          )}
          {(nested || json) && (
            <Row className="gap-x-1">
              {nested && <LinkButton onClick={() => setB64In(r.out.trim())}>The result is Base64 too: decode it again</LinkButton>}
              {json && <LinkButton onClick={() => openTool("json-formatter", r.out)}>Open in JSON formatter</LinkButton>}
            </Row>
          )}
          <Figs items={[
            { label: "Bytes", value: formatBytes(r.bytes) },
            { label: "Text characters", value: [...(enc ? value : r.out).slice(0, 200_000)].length.toLocaleString("en-US") },
            { label: "Base64 length", value: (enc ? r.out : value).replace(/\s/g, "").length.toLocaleString("en-US") },
          ]} />
          <Note>UTF-8 is right for almost everything, including Khmer. Use UTF-16 LE for Windows or .NET <code>Encoding.Unicode</code> values, and Latin-1 for old Western-European systems.</Note>
        </Pane>
      </Cols>
    </div>
  );
}

export const base64Text: ToolDef = {
  id: "base64-text",
  cat: "encoding",
  name: "Base64 encode & decode",
  desc: "Encode text to Base64 or decode Base64 to text, in UTF-8, UTF-16 or Latin-1, one value or a list.",
  keywords: "base64 b64 encode encoder decode decoder to text from text utf-8 utf-16 latin1 url-safe base64url mime atob btoa convert",
  icon: Type,
  sample: { label: "Base64 text", text: SAMPLE_B64_TEXT },
  detect: detectText,
  component: Base64Text,
};
