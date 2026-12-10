import { useMemo, useState } from "react";
import { Type } from "lucide-react";
import type { ToolDef, ToolProps } from "../../core/types";
import { useApp } from "../../core/app";
import { Badge, Checkbox, CodeArea, Cols, CopyButton, Figs, LinkButton, Note, Output, Pane, Row, Status } from "../../components/ui";
import { formatBytes, plural, utf8Encode } from "../../lib/bytes";
import { useStored } from "../../lib/store";
import { decodeB64, encodeB64, hexDump, printableRatio, tryUtf8, type B64Info, type B64Options } from "./b64";
import { sniff } from "./sniff";
import { clip, clipNote } from "./shared";
import { decodePrintable, detectText, SAMPLE_B64_TEXT } from "./detect";

const SAMPLE_TEXT = "Merchant: Coffee Corner\nAmount: 4.50 USD\nសូមអរគុណ (thank you)";

type Src = "text" | "b64";

function Base64Text({ input }: ToolProps) {
  const fromInput = input != null && decodePrintable(input) != null;
  const [src, setSrc] = useState<Src>(fromInput ? "b64" : "text");
  const [textVal, setTextVal] = useState(() => (input != null && !fromInput ? input : SAMPLE_TEXT));
  const [b64Val, setB64Val] = useState(() => (fromInput ? input!.trim() : ""));
  const [opts, setOpts] = useStored<B64Options>("b64-text-opts", { urlSafe: false, noPad: false, wrap: false });
  const { openTool } = useApp();

  const r = useMemo((): { text: string; b64: string; bytes: Uint8Array | null; info: B64Info | null; error: string | null; notUtf8: boolean } => {
    if (src === "text") {
      const bytes = utf8Encode(textVal);
      return { text: textVal, b64: encodeB64(bytes, opts), bytes, info: null, error: null, notUtf8: false };
    }
    if (!b64Val.trim()) return { text: "", b64: b64Val, bytes: null, info: null, error: null, notUtf8: false };
    try {
      const { bytes, info } = decodeB64(b64Val);
      const text = tryUtf8(bytes);
      return { text: text ?? "", b64: b64Val, bytes, info, error: null, notUtf8: text == null };
    } catch (e) {
      return { text: "", b64: b64Val, bytes: null, info: null, error: (e as Error).message, notUtf8: false };
    }
  }, [src, textVal, b64Val, opts]);

  const setOpt = (k: keyof B64Options, v: boolean) => {
    const next = { ...opts, [k]: v };
    setOpts(next);
    if (src === "b64" && r.bytes) setB64Val(encodeB64(r.bytes, next));
  };

  const textView = src === "text" ? { text: textVal, clipped: false } : clip(r.text);
  const b64View = src === "b64" ? { text: b64Val, clipped: false } : clip(r.b64);
  const type = r.notUtf8 && r.bytes ? sniff(r.bytes) : null;
  const bytesLen = r.bytes?.length ?? 0;
  const ctrl = src === "b64" && r.text && printableRatio(r.text) < 0.95;

  return (
    <Cols>
      <Pane title="Text (UTF-8)" actions={<>
        <LinkButton onClick={() => { setSrc("text"); setTextVal(SAMPLE_TEXT); }}>Example</LinkButton>
        <LinkButton onClick={() => { setSrc("text"); setTextVal(""); }}>Clear</LinkButton>
        <CopyButton text={r.text} label="Copy text" />
      </>}>
          <CodeArea aria-label="Plain text" size="lg" value={textView.text} readOnly={textView.clipped}
            onChange={(e) => { setSrc("text"); setTextVal(e.target.value); }}
            placeholder={r.notUtf8 ? "These bytes are not text. See the hex view below." : "Type or paste text to encode"} />
        {textView.clipped && <Note>{clipNote(r.text.length)}</Note>}
        {src === "b64" && r.notUtf8 && r.bytes ? (
          <>
            <Status kind="warn">The decoded {plural(bytesLen, "byte")} are not valid UTF-8 text{type && type.ext !== "bin" ? `: they look like a ${type.label}` : ""}. Showing hex instead.</Status>
            <Row className="gap-x-1">
              {type?.kind === "image" && <LinkButton onClick={() => openTool("base64-image", b64Val)}>Open in Base64 to image</LinkButton>}
              <LinkButton onClick={() => openTool("base64-file", b64Val)}>Save as a file</LinkButton>
              {bytesLen <= 4096 && <LinkButton onClick={() => openTool("hex-converter", Array.from(r.bytes!, (x) => x.toString(16).padStart(2, "0")).join(""))}>Open in Hex converter</LinkButton>}
            </Row>
            <Output wrap={false} className="text-[11px]">{hexDump(r.bytes, 512)}{bytesLen > 512 ? `\n… ${plural(bytesLen - 512, "more byte")}` : ""}</Output>
          </>
        ) : src === "b64" && r.bytes ? (
          <Status kind={ctrl ? "warn" : "ok"}>{ctrl ? "Decoded, but the text has control characters. It may be binary data." : `Decoded ${plural(bytesLen, "byte")} of UTF-8 text.`}</Status>
        ) : <Status>{textVal ? `${plural(bytesLen, "byte")} as UTF-8.` : "Type text on the left or paste Base64 on the right."}</Status>}
        <Note>Text is converted to bytes as UTF-8, the same as <code>getBytes(UTF_8)</code> in Java and <code>toByteArray()</code> in Kotlin.</Note>
      </Pane>

      <Pane title="Base64" actions={<>
        <LinkButton onClick={() => { setSrc("b64"); setB64Val(""); }}>Clear</LinkButton>
        <CopyButton text={r.b64} label="Copy Base64" />
      </>}>
          <CodeArea aria-label="Base64" size="lg" value={b64View.text} readOnly={b64View.clipped}
            onChange={(e) => { setSrc("b64"); setB64Val(e.target.value); }}
            placeholder="Paste Base64 to decode (standard or URL-safe, padding optional)" />
        {b64View.clipped && <Note>{clipNote(r.b64.length)}</Note>}
        {r.error ? <Status kind="err">{r.error}</Status>
          : src === "b64" && r.info ? (
            <Row className="gap-x-2">
              <Status kind="ok">Valid Base64</Status>
              <Badge>{r.info.urlSafe ? "URL-safe alphabet" : "Standard alphabet"}</Badge>
              {r.info.unpadded && <Badge>No padding</Badge>}
              {r.info.whitespace && <Badge>Had line breaks</Badge>}
              {r.info.dataUri !== null && <Badge>data: URI</Badge>}
            </Row>
          ) : <Status>{src === "text" ? "Edit either side: the other one follows." : ""}</Status>}
        <Row>
          <Checkbox checked={!!opts.urlSafe} onChange={(v) => setOpt("urlSafe", v)} label="URL-safe (- _)" />
          <Checkbox checked={!!opts.noPad} onChange={(v) => setOpt("noPad", v)} label="No padding" />
          <Checkbox checked={!!opts.wrap} onChange={(v) => setOpt("wrap", v)} label="Wrap at 76 (MIME)" />
        </Row>
        <Figs items={[
          { label: "Characters", value: r.text ? [...r.text.slice(0, 200_000)].length.toLocaleString("en-US") : "0" },
          { label: "Bytes", value: formatBytes(bytesLen) },
          { label: "Base64 length", value: r.b64.replace(/\s/g, "").length.toLocaleString("en-US") },
        ]} />
        <Note>Decoding accepts standard and URL-safe Base64, with or without padding, line breaks or a <code>data:</code> prefix. Options apply to the Base64 this page writes.</Note>
      </Pane>
    </Cols>
  );
}

export const base64Text: ToolDef = {
  id: "base64-text",
  cat: "encoding",
  name: "Base64 text",
  desc: "Encode text to Base64 and decode it back, with URL-safe and MIME options.",
  keywords: "base64 b64 encode decode text utf-8 url-safe base64url mime atob btoa",
  icon: Type,
  sample: { label: "Base64 text", text: SAMPLE_B64_TEXT },
  detect: detectText,
  component: Base64Text,
};
