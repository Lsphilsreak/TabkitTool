/** Hash & HMAC: every common digest of text or a file at once, with a "compare with" check. */
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { Fingerprint, X } from "lucide-react";
import type { ToolDef, ToolProps } from "../../core/types";
import { useRecord } from "../../lib/history";
import { Badge, Button, CodeArea, Cols, CopyButton, Dropzone, Field, LinkButton, Note, Pane, Segmented, Status, TextInput, cx } from "../../components/ui";
import { formatBytes, plural, utf8Encode } from "../../lib/bytes";
import { createHashers, detectHash, digestAll, findMatch, formatDigest, keyBytes, parseExpected, type Digest, type KeyFormat, type OutFormat } from "./hash";
import { PrivacyNote, Spinner } from "./parts";

const CHUNK = 4 * 1024 * 1024;
const SAMPLE_TEXT = "The quick brown fox jumps over the lazy dog";

type FileState = { file: File; digests: Digest[] | null; done: number; error: string | null };

function HashHmac({ input }: ToolProps) {
  const inputIsHash = Boolean(input && detectHash(input));
  const [source, setSource] = useState<"text" | "file">("text");
  const [text, setText] = useState(() => (input && !inputIsHash ? input : inputIsHash ? "" : SAMPLE_TEXT));
  const [compare, setCompare] = useState(inputIsHash ? input!.trim() : "");
  const [mode, setMode] = useState<"hash" | "hmac">("hash");
  const [key, setKey] = useState("");
  useRecord(text); // the message only: the HMAC key is never saved
  const [keyFormat, setKeyFormat] = useState<KeyFormat>("text");
  const [fmt, setFmt] = useState<OutFormat>("hex");
  const [fileState, setFileState] = useState<FileState | null>(null);

  const deferred = useDeferredValue(text);
  const bytes = useMemo(() => utf8Encode(deferred), [deferred]);

  const keyParsed = useMemo((): { bytes: Uint8Array | null; error: string | null } => {
    if (mode !== "hmac") return { bytes: null, error: null };
    try { return { bytes: keyBytes(key, keyFormat), error: null }; } catch (e) { return { bytes: null, error: (e as Error).message }; }
  }, [mode, key, keyFormat]);
  const hmacKey = mode === "hmac" ? keyParsed.bytes : undefined;
  const hmacBlocked = mode === "hmac" && !keyParsed.bytes;

  const textDigests = useMemo(() => (source === "text" && !hmacBlocked ? digestAll(bytes, hmacKey ?? undefined) : null), [source, bytes, hmacKey, hmacBlocked]);

  // files are hashed in chunks so big files do not freeze the page
  const file = fileState?.file ?? null;
  useEffect(() => {
    if (!file || source !== "file" || hmacBlocked) return;
    let live = true;
    (async () => {
      setFileState({ file, digests: null, done: 0, error: null });
      try {
        const h = createHashers(hmacKey ?? undefined);
        for (let i = 0; i < file.size; i += CHUNK) {
          const chunk = new Uint8Array(await file.slice(i, i + CHUNK).arrayBuffer());
          if (!live) return;
          h.update(chunk);
          setFileState({ file, digests: null, done: Math.min(file.size, i + CHUNK), error: null });
          await new Promise((r) => setTimeout(r, 0));
        }
        if (live) setFileState({ file, digests: h.digest(), done: file.size, error: null });
      } catch (e) {
        if (live) setFileState({ file, digests: null, done: 0, error: "Could not read the file: " + (e as Error).message });
      }
    })();
    return () => { live = false; };
  }, [file, source, hmacKey, hmacBlocked]);

  const digests = source === "text" ? textDigests : fileState?.digests ?? null;
  const expected = useMemo(() => parseExpected(compare), [compare]);
  const match = digests ? findMatch(digests, expected) : -1;
  const allText = digests ? digests.map((d) => `${(mode === "hmac" ? "HMAC-" : "") + d.algo.name}: ${formatDigest(d.bytes, fmt)}`).join("\n") : "";
  const hashing = source === "file" && fileState && !fileState.digests && !fileState.error;

  return (
    <Cols wide="right">
      <Pane title="Input">
        <Segmented value={source} onChange={setSource} options={[{ value: "text", label: "Text" }, { value: "file", label: "File" }]} />
        {source === "text" ? (
          <>
            <Field label="Text, hashed as UTF-8" htmlFor="hash-text" action={<LinkButton onClick={() => setText("")}>Clear</LinkButton>}>
              <CodeArea id="hash-text" size="md" value={text} onChange={(e) => setText(e.target.value)} placeholder="Type or paste text" />
            </Field>
            <Note>{plural(bytes.length, "byte")}{/\n$/.test(text) ? ". The text ends with a line break, which changes the hash (echo adds one too; use echo -n)." : "."}</Note>
          </>
        ) : (
          <>
            <Dropzone onFile={(f) => setFileState({ file: f, digests: null, done: 0, error: null })}>
              <span><b className="text-ink">Choose a file</b> or drop it here</span>
              <span className="text-[12.5px]">Any size. It is read in this browser and never uploaded.</span>
            </Dropzone>
            {fileState && (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-sunk px-3.5 py-2.5 text-[13.5px]">
                <span className="min-w-0">
                  <b className="block truncate">{fileState.file.name}</b>
                  <span className="text-muted">{formatBytes(fileState.file.size)}{hashing ? ` · ${Math.round((fileState.done / Math.max(1, fileState.file.size)) * 100)}% read` : ""}</span>
                </span>
                <Button variant="ghost" size="sm" aria-label="Remove file" onClick={() => setFileState(null)}><X /></Button>
              </div>
            )}
            {fileState?.error && <Status kind="err">{fileState.error}</Status>}
          </>
        )}

        <Field label="Mode">
          <Segmented value={mode} onChange={setMode} options={[{ value: "hash", label: "Hash" }, { value: "hmac", label: "HMAC" }]} />
        </Field>
        {mode === "hmac" && (
          <>
            <Field label="HMAC key" htmlFor="hmac-key" action={<Segmented size="sm" value={keyFormat} onChange={setKeyFormat} options={[{ value: "text", label: "Text" }, { value: "hex", label: "Hex" }, { value: "base64", label: "Base64" }]} />}>
              <TextInput id="hmac-key" mono value={key} onChange={(e) => setKey(e.target.value)} placeholder={keyFormat === "text" ? "Secret key, UTF-8" : keyFormat === "hex" ? "e.g. 0b0b0b0b…" : "Base64 key"} />
            </Field>
            {keyParsed.error ? <Status kind="err">{keyParsed.error}</Status>
              : <Status>{key ? `Key: ${plural(keyParsed.bytes?.length ?? 0, "byte")}.` : "An empty key is allowed but rarely what you want."}</Status>}
            <PrivacyNote>The key is not saved and never leaves this tab.</PrivacyNote>
          </>
        )}
      </Pane>

      <Pane title={mode === "hmac" ? "HMAC results" : "Hashes"}
        actions={<>
          <Segmented size="sm" value={fmt} onChange={setFmt} options={[{ value: "hex", label: "hex" }, { value: "HEX", label: "HEX" }, { value: "base64", label: "Base64" }]} />
          <CopyButton text={allText} label="Copy all" />
        </>}>
        <Field label="Compare with" htmlFor="hash-compare" action={compare && <LinkButton onClick={() => setCompare("")}>Clear</LinkButton>}>
          <TextInput id="hash-compare" mono value={compare} onChange={(e) => setCompare(e.target.value)} placeholder="Paste an expected hash, hex or Base64" />
        </Field>
        {compare.trim() && (
          !expected ? <Status kind="warn">This is not hex or Base64, so it cannot be compared.</Status>
            : !digests ? <Status>Waiting for results…</Status>
            : match >= 0 ? <Status kind="ok">Matches {mode === "hmac" ? "HMAC-" : ""}{digests[match].algo.name}.</Status>
            : <Status kind="err">No algorithm matches ({expected.length * 8}-bit value). Check the input: a trailing line break, spaces or a different text encoding change every hash.</Status>
        )}

        {source === "file" && !fileState ? <Status>Choose a file to hash it.</Status>
          : hmacBlocked ? <Status>Fix the key to see the results.</Status>
          : hashing ? <Status><span className="inline-flex items-center gap-2"><Spinner />Hashing {fileState!.file.name}…</span></Status>
          : digests && (
          <div className="overflow-x-auto rounded-xl border border-line">
            <table className="w-full border-collapse text-[13.5px]">
              <tbody>
                {digests.map((d, i) => (
                  <tr key={d.algo.id} className={cx("border-b border-line last:border-0 align-middle", i === match ? "bg-emerald-50 dark:bg-emerald-500/10" : "even:bg-sunk/60")}>
                    <th scope="row" className="w-px whitespace-nowrap px-3.5 py-2.5 text-left font-semibold">
                      <span className="flex items-center gap-2">
                        {mode === "hmac" ? "HMAC-" : ""}{d.algo.name}
                        {i === match && <Badge kind="ok">Match</Badge>}
                        {d.algo.weak && mode === "hash" && i !== match && <span title="Broken for security use; fine for checksums"><Badge>weak</Badge></span>}
                      </span>
                    </th>
                    <td className="px-2 py-2.5 font-mono text-[12.5px] break-all">{formatDigest(d.bytes, fmt)}</td>
                    <td className="w-px px-2 py-1.5"><CopyButton size="sm" variant="ghost" text={formatDigest(d.bytes, fmt)} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Note>MD5 and SHA-1 are fine for checksums but broken for signatures and passwords. For passwords use a slow hash such as bcrypt or Argon2, not these.</Note>
      </Pane>
    </Cols>
  );
}

export const hashHmac: ToolDef = {
  id: "hash-hmac",
  cat: "security",
  name: "Hash & HMAC",
  desc: "MD5, SHA-1, SHA-2 and SHA-3 of text or a file, and HMACs.",
  keywords: "hash digest checksum md5 sha1 sha256 sha512 sha3 hmac file compare verify integrity",
  icon: Fingerprint,
  detect: detectHash,
  component: HashHmac,
};
