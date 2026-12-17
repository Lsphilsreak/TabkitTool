import { useDeferredValue, useMemo, useState, type ReactNode } from "react";
import { ExternalLink, FileArchive } from "lucide-react";
import type { ToolDef, ToolProps } from "../../core/types";
import { useRecord } from "../../lib/history";
import { useApp } from "../../core/app";
import { Button, Checkbox, CodeArea, Cols, CopyButton, DownloadButton, Dropzone, Field, Figs, KV, LinkButton, Note, Output, Pane, Row, Segmented, Status, TextInput } from "../../components/ui";
import { formatBytes, plural, utf8Decode } from "../../lib/bytes";
import { useStored } from "../../lib/store";
import { decodeInput, encodeB64, hexDump, type DecodedInput } from "./b64";
import { sniff, type FileType } from "./sniff";
import { clip, clipNote, readBytes, VIEW_LIMIT } from "./shared";
import { detectFile, SAMPLE_PDF } from "./detect";


/** Types that are safe to open in a new tab (no scripts can run in them). */
const OPENABLE: Record<string, string> = {
  "application/pdf": "application/pdf", "image/png": "image/png", "image/jpeg": "image/jpeg", "image/gif": "image/gif",
  "image/webp": "image/webp", "image/bmp": "image/bmp", "image/x-icon": "image/x-icon", "text/plain": "text/plain",
  "application/json": "text/plain", "application/xml": "text/plain", "application/x-pem-file": "text/plain",
};

type Mode = "decode" | "encode";

function Base64File({ input }: ToolProps) {
  const [mode, setMode] = useState<Mode>("decode");
  const switcher = <Segmented value={mode} onChange={setMode} options={[{ value: "decode", label: "Base64 to file" }, { value: "encode", label: "File to Base64" }]} />;
  return mode === "decode" ? <Decode input={input} switcher={switcher} /> : <Encode switcher={switcher} />;
}

const extOf = (name: string) => (/\.([a-z0-9]+)$/i.exec(name)?.[1] || "").toLowerCase();
const SAME_EXT: Record<string, string[]> = { jpg: ["jpeg", "jpe"], tiff: ["tif"], txt: ["text", "log", "csv", "md", "b64"], zip: ["jar", "apk"], html: ["htm"], gz: ["tgz"] };

function Decode({ input, switcher }: { input: string | null; switcher: ReactNode }) {
  const [text, setText] = useState(() => input?.trim() || SAMPLE_PDF);
  useRecord(text);
  const [name, setName] = useState<string | null>(null);
  const deferred = useDeferredValue(text);
  const { openTool } = useApp();

  const parsed = useMemo((): { d: DecodedInput | null; error: string | null } => {
    if (!deferred.trim()) return { d: null, error: null };
    try { return { d: decodeInput(deferred), error: null }; } catch (e) { return { d: null, error: (e as Error).message }; }
  }, [deferred]);
  const bytes = parsed.d?.bytes ?? null;
  const type = useMemo(() => (bytes ? sniff(bytes) : null), [bytes]);
  const fileName = name ?? (type ? (type.ext === "bin" ? "file.bin" : `file.${type.ext}`) : "file.bin");
  const ext = extOf(fileName);
  const extMismatch = type && type.ext !== "bin" && ext && ext !== type.ext && !(SAME_EXT[type.ext] || []).includes(ext);
  const preview = useMemo(() => {
    if (!bytes || !type) return "";
    if (type.kind === "text") {
      const s = utf8Decode(bytes.subarray(0, 4000));
      return s + (bytes.length > 4000 ? "\n…" : "");
    }
    return hexDump(bytes, 256) + (bytes.length > 256 ? `\n… ${plural(bytes.length - 256, "more byte")}` : "");
  }, [bytes, type]);
  const openMime = type ? OPENABLE[type.mime] : undefined;

  const open = () => {
    if (!bytes || !openMime) return;
    const u = URL.createObjectURL(new Blob([bytes as BlobPart], { type: openMime }));
    window.open(u, "_blank", "noopener");
    setTimeout(() => URL.revokeObjectURL(u), 60_000);
  };

  return (
    <Cols>
      <Pane title="Base64">
        {switcher}
        <Field label="Base64 or data URI" htmlFor="b64f-in"
          action={<span className="flex gap-1">
            <LinkButton onClick={() => { setText(SAMPLE_PDF); setName(null); }}>Example</LinkButton>
            <LinkButton onClick={() => { setText(""); setName(null); }}>Clear</LinkButton>
          </span>}>
          <CodeArea id="b64f-in" size="lg" value={clip(text).text} readOnly={text.length > VIEW_LIMIT} onChange={(e) => setText(e.target.value)}
            placeholder="Paste Base64 (JVBERi0…, UEsDB…) or a data:…;base64,… URI" />
        </Field>
        {text.length > VIEW_LIMIT && <Note>{clipNote(text.length)} Clear the field to paste something else.</Note>}
        {!text.trim() ? <Status>Paste Base64 to turn it back into a file.</Status>
          : parsed.error ? <Status kind="err">{parsed.error}</Status>
          : bytes && <Status kind="ok">Valid Base64: {formatBytes(bytes.length)} of data{parsed.d!.source === "data-uri" ? `, data URI says ${parsed.d!.declaredMime}` : ""}.</Status>}
        <Note>Standard and URL-safe Base64 both work, with or without padding and line breaks. The file type is detected from its first bytes (its "magic number").</Note>
      </Pane>

      <Pane title="File" actions={bytes && <>
        {openMime && <Button onClick={open}><ExternalLink />Open</Button>}
        <DownloadButton variant="primary" filename={fileName || "file.bin"} mime={type?.mime} data={() => bytes as BlobPart} />
      </>}>
        <Figs items={[
          { label: "Type", value: type ? (type.ext === "bin" ? "Unknown" : type.ext.toUpperCase()) : "–" },
          { label: "Size", value: bytes ? formatBytes(bytes.length) : "–" },
          { label: "Category", value: type ? type.kind[0].toUpperCase() + type.kind.slice(1) : "–" },
        ]} />
        {type && <KV rows={[["Detected", type.label], ["MIME type", <span className="font-mono text-[12.5px]">{type.mime}</span>]]} />}
        <Field label="File name" htmlFor="b64f-name" action={name !== null ? <LinkButton onClick={() => setName(null)}>Reset</LinkButton> : undefined}>
          <TextInput id="b64f-name" mono value={fileName} onChange={(e) => setName(e.target.value)} />
        </Field>
        {extMismatch ? <Status kind="warn">The content is a {type!.label}, but the name ends in .{ext}. It may not open correctly.</Status>
          : type?.kind === "image" ? <Status kind="info">This is an image. <LinkButton onClick={() => openTool("base64-image", text)}>Preview it in Base64 to image</LinkButton></Status>
          : type?.ext === "bin" && bytes ? <Status kind="warn">Unknown format. It may be encrypted or compressed data; check the hex below.</Status>
          : null}
        {bytes && (
          <Field label={type?.kind === "text" ? "Text preview" : "First bytes (hex)"}>
            <Output wrap={type?.kind === "text"} className="max-h-72 text-[11px]">{preview}</Output>
          </Field>
        )}
      </Pane>
    </Cols>
  );
}

interface Picked { name: string; size: number; mime: string; bytes: Uint8Array; type: FileType }

function Encode({ switcher }: { switcher: ReactNode }) {
  const [file, setFile] = useState<Picked | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [opts, setOpts] = useStored("b64-file-opts", { format: "b64" as "b64" | "uri", urlSafe: false, wrap: false });

  const out = useMemo(() => {
    if (!file) return "";
    const b64 = encodeB64(file.bytes, { urlSafe: opts.format === "b64" && opts.urlSafe, wrap: opts.format === "b64" && opts.wrap });
    return opts.format === "uri" ? `data:${file.mime || file.type.mime};base64,${b64}` : b64;
  }, [file, opts]);
  const view = clip(out);

  const onFile = async (f: File) => {
    setError(null);
    setBusy(true);
    try {
      const bytes = await readBytes(f);
      setFile({ name: f.name, size: f.size, mime: f.type, bytes, type: sniff(bytes) });
    } catch (e) { setError("Could not read the file: " + (e as Error).message); }
    setBusy(false);
  };

  return (
    <Cols>
      <Pane title="File">
        {switcher}
        <Dropzone onFile={onFile}>
          <span><b className="text-ink">Choose a file</b> or drop it here</span>
          <span className="text-[12.5px]">Any type: PDF, ZIP, DOCX, images, keys… It stays on this device.</span>
        </Dropzone>
        {busy && <Status>Reading the file…</Status>}
        {error && <Status kind="err">{error}</Status>}
        {file && <KV rows={[
          ["Name", file.name],
          ["Size", `${formatBytes(file.size)} (${plural(file.size, "byte")})`],
          ["MIME type", <span className="font-mono text-[12.5px]">{file.mime || "not given by the browser"}</span>],
          ["Detected", file.type.label],
        ]} />}
        <Segmented value={opts.format} onChange={(v) => setOpts({ ...opts, format: v })}
          options={[{ value: "b64", label: "Raw Base64" }, { value: "uri", label: "Data URI" }]} />
        {opts.format === "b64" && (
          <Row>
            <Checkbox checked={opts.urlSafe} onChange={(v) => setOpts({ ...opts, urlSafe: v })} label="URL-safe (- _), no padding" />
            <Checkbox checked={opts.wrap} onChange={(v) => setOpts({ ...opts, wrap: v })} label="Wrap at 76 (MIME)" />
          </Row>
        )}
        <Note>Raw Base64 is what most APIs expect in a JSON field (e.g. a document upload). A data URI also carries the MIME type, for use in HTML and CSS.</Note>
      </Pane>

      <Pane title={opts.format === "uri" ? "Data URI" : "Base64"} actions={<>
        <DownloadButton filename={(file?.name || "file") + ".b64.txt"} mime="text/plain" data={() => out} label="Download .txt" />
        <CopyButton text={out} />
      </>}>
        <CodeArea readOnly size="lg" value={view.text} aria-label="Base64 output" placeholder="Choose a file to see its Base64 here." />
        {view.clipped && <Note>{clipNote(out.length)}</Note>}
        {file ? <Status kind="ok">Encoded {formatBytes(file.size)} into {plural(out.length, "character")}.</Status>
          : <Status>Nothing is uploaded: the file is read in your browser.</Status>}
        <Figs items={[
          { label: "File size", value: file ? formatBytes(file.size) : "–" },
          { label: "Base64 size", value: file ? formatBytes(out.length) : "–" },
          { label: "Overhead", value: file && file.size ? "+" + Math.round((out.length / file.size - 1) * 100) + "%" : "–" },
        ]} />
      </Pane>
    </Cols>
  );
}

export const base64File: ToolDef = {
  id: "base64-file",
  cat: "encoding",
  name: "Base64 file",
  desc: "Turn any file into Base64 or a data URI, and Base64 back into a file.",
  keywords: "base64 file pdf zip docx xlsx binary download upload data uri attachment magic bytes mime",
  icon: FileArchive,
  sample: { label: "Base64 PDF", text: SAMPLE_PDF },
  detect: detectFile,
  component: Base64File,
};
