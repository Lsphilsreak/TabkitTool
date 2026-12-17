import { useMemo, useState } from "react";
import { Image as ImageIcon } from "lucide-react";
import type { ToolDef, ToolProps } from "../../core/types";
import { useRecord } from "../../lib/history";
import { useApp } from "../../core/app";
import { CodeArea, Cols, CopyButton, DownloadButton, Dropzone, Field, Figs, KV, LinkButton, Note, Pane, Row, Segmented, Status } from "../../components/ui";
import { bytesToB64, formatBytes, plural } from "../../lib/bytes";
import { decodeInput, type DecodedInput } from "./b64";
import { BROWSER_IMAGES, imageSize, sniff, type FileType } from "./sniff";
import { clip, clipNote, dataUri, dims, ImageStage, ImageView, readBytes, useObjectUrl, VIEW_LIMIT } from "./shared";
import { detectImage, SAMPLE_PNG } from "./detect";


const normMime = (m: string) => (m === "image/jpg" || m === "image/pjpeg" ? "image/jpeg" : m === "image/vnd.microsoft.icon" ? "image/x-icon" : m);

type Mode = "decode" | "encode";

function Base64Image({ input }: ToolProps) {
  const [mode, setMode] = useState<Mode>("decode");
  return mode === "decode" ? <Decode input={input} mode={mode} setMode={setMode} /> : <Encode mode={mode} setMode={setMode} />;
}

function ModeSwitch({ mode, setMode }: { mode: Mode; setMode: (m: Mode) => void }) {
  return <Segmented value={mode} onChange={setMode} options={[{ value: "decode", label: "Base64 to image" }, { value: "encode", label: "Image to Base64" }]} />;
}

function Decode({ input, mode, setMode }: { input: string | null; mode: Mode; setMode: (m: Mode) => void }) {
  const [text, setText] = useState(() => input?.trim() || "data:image/png;base64," + SAMPLE_PNG);
  useRecord(text);
  const [natural, setNatural] = useState<{ url: string; width: number; height: number } | null>(null);
  const [broken, setBroken] = useState<string | null>(null);
  const { openTool } = useApp();

  const parsed = useMemo((): { d: DecodedInput | null; error: string | null } => {
    if (!text.trim()) return { d: null, error: null };
    try { return { d: decodeInput(text), error: null }; } catch (e) { return { d: null, error: (e as Error).message }; }
  }, [text]);
  const bytes = parsed.d?.bytes ?? null;
  const type = useMemo(() => (bytes ? sniff(bytes) : null), [bytes]);
  const headerSize = useMemo(() => (bytes && type?.kind === "image" ? imageSize(bytes) : null), [bytes, type]);
  const showable = !!type && BROWSER_IMAGES.has(type.mime);
  const url = useObjectUrl(showable ? bytes : null, type?.mime ?? "");
  const size = headerSize ?? (natural && natural.url === url ? natural : null);
  const declared = parsed.d?.declaredMime ? normMime(parsed.d.declaredMime) : null;
  const b64 = () => (parsed.d?.source === "base64" ? text.replace(/\s/g, "") : bytesToB64(bytes!));

  return (
    <Cols>
      <Pane title="Input">
        <ModeSwitch mode={mode} setMode={setMode} />
        <Field label="Base64 or data URI" htmlFor="b64i-in"
          action={<span className="flex gap-1">
            <LinkButton onClick={() => setText("data:image/png;base64," + SAMPLE_PNG)}>Example</LinkButton>
            <LinkButton onClick={() => setText("")}>Clear</LinkButton>
          </span>}>
          <CodeArea id="b64i-in" size="lg" value={clip(text).text} readOnly={text.length > VIEW_LIMIT} onChange={(e) => setText(e.target.value)}
            placeholder="Paste Base64 (iVBORw0KGgo…, /9j/…) or a data:image/…;base64,… URI. SVG markup works too." />
        </Field>
        {text.length > VIEW_LIMIT && <Note>{clipNote(text.length)} Clear the field to paste something else.</Note>}
        {!text.trim() ? <Status>Paste Base64 image data to preview it.</Status>
          : parsed.error ? <Status kind="err">{parsed.error}</Status>
          : <Status kind="ok">Decoded {plural(bytes!.length, "byte")}{parsed.d!.source === "data-uri" ? ` from a data URI (${parsed.d!.declaredMime})` : parsed.d!.source === "markup" ? " of SVG markup" : ""}.</Status>}
        <Note>Accepts raw Base64 (standard or URL-safe, with or without padding and line breaks), <code>data:</code> URIs (Base64 or URL-encoded, as in CSS) and SVG markup. The type is read from the bytes, not trusted from the data URI.</Note>
      </Pane>

      <Pane title="Preview" actions={bytes && type && <>
        <DownloadButton filename={"image." + type.ext} mime={type.mime} data={() => bytes as BlobPart} />
        <CopyButton variant="secondary" label="Copy Base64" text={b64} />
        <CopyButton label="Copy data URI" text={() => dataUri(type.mime, b64())} />
      </>}>
        {showable && url && !(broken === url) ? (
          <>
            <ImageView url={url} alt={`Decoded ${type!.label}`} onSize={(d) => setNatural({ url, ...d })} onError={() => setBroken(url)} />
          </>
        ) : (
          <ImageStage backdrop="checker" className="text-center text-[14px] text-muted">
            <span className="max-w-xs">{!bytes ? "The image appears here." : broken === url ? "The browser could not draw this image." : type?.kind === "image" ? `${type.label}: browsers cannot show this format. Download it to view.` : `${type!.label}, not an image.`}</span>
          </ImageStage>
        )}
        {bytes && type && (
          broken === url && showable ? <Status kind="err">The {type.label} header is there, but the data is damaged or cut off. Check that you copied the whole value.</Status>
          : type.ext === "pdf" ? <Status kind="warn">This is a PDF document, not an image. <LinkButton onClick={() => openTool("base64-file", text)}>Open it in Base64 file</LinkButton></Status>
          : type.kind !== "image" ? <Status kind="warn">This is {type.ext === "bin" ? "not a known image format" : `a ${type.label}, not an image`}. <LinkButton onClick={() => openTool("base64-file", text)}>Open it in Base64 file</LinkButton></Status>
          : declared && declared !== type.mime ? <Status kind="warn">The data URI says {declared}, but the bytes are a {type.label}. Download and Copy use the real type.</Status>
          : <Status kind="ok">{type.label}{size ? `, ${dims(size)} px` : ""}, {formatBytes(bytes.length)}.</Status>
        )}
        <Figs items={[
          { label: "Type", value: type ? (type.kind === "image" ? type.ext.toUpperCase() : type.ext === "bin" ? "Unknown" : type.ext.toUpperCase()) : "–" },
          { label: "Dimensions", value: dims(size) },
          { label: "File size", value: bytes ? formatBytes(bytes.length) : "–" },
          { label: "Base64 size", value: bytes ? formatBytes(Math.ceil(bytes.length / 3) * 4) : "–" },
        ]} />
      </Pane>
    </Cols>
  );
}

interface Picked { name: string; bytes: Uint8Array; type: FileType; b64: string; browserMime: string }

function Encode({ mode, setMode }: { mode: Mode; setMode: (m: Mode) => void }) {
  const [file, setFile] = useState<Picked | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(null);
  const showable = !!file && BROWSER_IMAGES.has(file.type.mime);
  const url = useObjectUrl(showable ? file!.bytes : null, file?.type.mime ?? "");
  const size = file ? imageSize(file.bytes) ?? natural : null;
  const mime = file ? (file.type.kind === "image" ? file.type.mime : file.browserMime || file.type.mime) : "";
  const uri = file ? dataUri(mime, file.b64) : "";
  const view = clip(uri);

  const onFile = async (f: File) => {
    setError(null);
    setNatural(null);
    try {
      const bytes = await readBytes(f);
      setFile({ name: f.name, bytes, type: sniff(bytes), b64: bytesToB64(bytes), browserMime: f.type });
    } catch (e) { setError("Could not read the file: " + (e as Error).message); }
  };

  return (
    <Cols>
      <Pane title="Image">
        <ModeSwitch mode={mode} setMode={setMode} />
        <Dropzone onFile={onFile} accept="image/*,.svg,.ico,.webp,.avif">
          <span><b className="text-ink">Choose an image</b> or drop it here</span>
          <span className="text-[12.5px]">PNG, JPEG, GIF, WebP, SVG, ICO, BMP. It stays on this device.</span>
        </Dropzone>
        {error && <Status kind="err">{error}</Status>}
        {file && (
          <>
            {showable && url ? (
              <>
                <ImageView url={url} alt={file.name} onSize={setNatural} />
              </>
            ) : <Status kind="warn">{file.type.kind === "image" ? `${file.type.label}: browsers cannot preview this format, but the Base64 is still correct.` : `This file is a ${file.type.label}, not an image. The Base64 is still correct; Base64 file may suit it better.`}</Status>}
            <KV rows={[
              ["Name", file.name],
              ["Type", <>{file.type.label} <span className="text-muted">({mime})</span></>],
              ["Dimensions", size ? dims(size) + " px" : "–"],
              ["File size", formatBytes(file.bytes.length)],
            ]} />
          </>
        )}
      </Pane>

      <Pane title="Base64" actions={<>
        <CopyButton variant="secondary" label="Copy Base64" text={file?.b64 ?? ""} />
        <CopyButton label="Copy data URI" text={uri} />
      </>}>
        <Field label="Data URI" htmlFor="b64i-out">
          <CodeArea id="b64i-out" readOnly size="lg" value={view.text} placeholder="Choose an image to see its Base64 here." />
        </Field>
        {view.clipped && <Note>{clipNote(uri.length)}</Note>}
        {file ? <Status kind={file.b64.length > 100_000 ? "warn" : "ok"}>{file.b64.length > 100_000
          ? `${formatBytes(uri.length)} of text. Data URIs this large slow pages down; consider serving the file instead.`
          : `Encoded ${formatBytes(file.bytes.length)} into ${plural(uri.length, "character")}.`}</Status>
          : <Status>Nothing is uploaded: the image is read in your browser.</Status>}
        <Row className="gap-x-2">
          <CopyButton size="sm" variant="secondary" label="Copy as CSS" text={file ? `background-image: url("${uri}");` : ""} />
          <CopyButton size="sm" variant="secondary" label="Copy as <img>" text={file ? `<img src="${uri}" alt=""${size ? ` width="${Math.round(size.width)}" height="${Math.round(size.height)}"` : ""}>` : ""} />
          <CopyButton size="sm" variant="secondary" label="Copy as Markdown" text={file ? `![${file.name}](${uri})` : ""} />
        </Row>
        <Figs items={[
          { label: "File size", value: file ? formatBytes(file.bytes.length) : "–" },
          { label: "Base64 size", value: file ? formatBytes(file.b64.length) : "–" },
          { label: "Overhead", value: file && file.bytes.length ? "+" + Math.round((file.b64.length / file.bytes.length - 1) * 100) + "%" : "–" },
        ]} />
      </Pane>
    </Cols>
  );
}


export const base64Image: ToolDef = {
  id: "base64-image",
  cat: "encoding",
  name: "Base64 to image",
  desc: "Preview Base64 or data URI images, or turn an image into Base64.",
  keywords: "base64 image data uri png jpeg jpg gif webp svg ico bmp preview decode encode img src css",
  icon: ImageIcon,
  sample: { label: "Image data URI", text: "data:image/png;base64," + SAMPLE_PNG },
  detect: detectImage,
  component: Base64Image,
};
