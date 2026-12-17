/**
 * RSA decrypt: same as Kotlin String.decryptRSA(privateKey), RSA/ECB/PKCS1Padding with a PKCS#8 or PKCS#1 key.
 * The private key lives only in React state: never stored, never logged.
 */
import { useMemo, useState } from "react";
import { FlaskConical, LockKeyhole, LockKeyholeOpen } from "lucide-react";
import type { ToolDef, ToolProps } from "../../core/types";
import { useRecord } from "../../lib/history";
import { useApp } from "../../core/app";
import { Badge, Button, CodeArea, Cols, CopyButton, Field, Figs, LinkButton, Note, Pane, Segmented, Stack, Status, cx } from "../../components/ui";
import { toPem } from "../../lib/asn1";
import { bytesToB64, plural } from "../../lib/bytes";
import { encryptRSA, parsePrivateKey, parsePublicKey, publicKeyDer, type RsaPrivateKey } from "../../lib/rsa";
import { cipherLines, decryptLines, decryptOne, detectRsaDecrypt } from "./decrypt";
import { generateRsaPair, keyFormats } from "./keygen";
import { KeyFingerprint, PrivacyNote, Spinner, ValueBlock } from "./parts";

const MAX_LINES = 500;
const TEST_VALUES = ["111111", "123456", "password@2026"];

function RsaDecrypt({ input }: ToolProps) {
  const { openTool } = useApp();
  const initial = input?.trim() ?? "";
  const inputIsKey = Boolean(initial) && detectRsaDecrypt(initial)?.score === 0.8;
  const [keyText, setKeyText] = useState(inputIsKey ? initial : "");
  const [mode, setMode] = useState<"single" | "batch">(!inputIsKey && cipherLines(initial).length > 1 ? "batch" : "single");
  const [cipher, setCipher] = useState(!inputIsKey ? initial : "");
  const [batch, setBatch] = useState(!inputIsKey ? initial : "");
  useRecord(mode === "single" ? cipher : batch); // ciphertext only: the private key is never saved
  const [pubView, setPubView] = useState<"b64" | "pem">("b64");
  const [loading, setLoading] = useState(false);
  const [loadMsg, setLoadMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const parsed = useMemo((): { key: RsaPrivateKey | null; error: string | null } => {
    if (!keyText.trim()) return { key: null, error: null };
    try { return { key: parsePrivateKey(keyText), error: null }; } catch (e) { return { key: null, error: (e as Error).message }; }
  }, [keyText]);
  const key = parsed.key;

  const pub = useMemo(() => {
    if (!key) return null;
    const der = publicKeyDer(key);
    return { der, b64: bytesToB64(der), pem: toPem(der, "PUBLIC KEY") };
  }, [key]);

  const single = useMemo(() => (key && cipher.trim() ? decryptOne(cipherLines(cipher)[0]?.value ?? cipher.trim(), key) : null), [key, cipher]);
  const lines = useMemo(() => (mode === "batch" ? cipherLines(batch) : []), [mode, batch]);
  const rows = useMemo(() => (key && mode === "batch" ? decryptLines(batch, key).slice(0, MAX_LINES) : []), [key, mode, batch]);
  const failed = rows.filter((r) => !r.ok);
  const hexRows = rows.filter((r) => r.ok && !r.utf8);
  const batchOut = rows.map((r) => r.out).join("\n");

  const loadTestPair = async () => {
    setLoading(true); setLoadMsg(null);
    try {
      const pair = await generateRsaPair(2048);
      const f = keyFormats(pair);
      const pk = parsePublicKey(f.publicB64);
      setKeyText(f.privatePem);
      setCipher(encryptRSA(TEST_VALUES[0], pk));
      setBatch(TEST_VALUES.map((v) => encryptRSA(v, pk)).join("\n"));
      setLoadMsg({ kind: "ok", text: `Generated a 2048-bit test pair in this browser. The values decrypt to ${TEST_VALUES.join(", ")}.` });
    } catch (e) {
      setLoadMsg({ kind: "err", text: (e as Error).message });
    } finally {
      setLoading(false);
    }
  };

  const keyStatus = !keyText.trim()
    ? <Status>Paste the private key: PKCS#8 (BEGIN PRIVATE KEY, Java's PKCS8EncodedKeySpec), PKCS#1 (BEGIN RSA PRIVATE KEY) or one-line Base64.</Status>
    : parsed.error ? <Status kind="err">{parsed.error}</Status>
    : key && <Status kind="ok">Valid RSA private key, {key.bits} bits, {key.format}.</Status>;

  return (
    <Cols>
      <Pane title="Input">
        <Field label="Private key" htmlFor="rsad-key"
          action={<span className="flex items-center gap-1">
            <LinkButton onClick={loadTestPair}>{loading ? <><Spinner className="mr-1 inline size-3.5" />Generating…</> : <><FlaskConical className="mr-1 inline size-3.5" />Load test pair</>}</LinkButton>
            <LinkButton onClick={() => { setKeyText(""); setLoadMsg(null); }}>Clear</LinkButton>
          </span>}>
          <CodeArea id="rsad-key" size="sm" rows={6} value={keyText} onChange={(e) => { setKeyText(e.target.value); setLoadMsg(null); }}
            placeholder={"-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBgkqhkiG9w0BAQEFAASC…\n-----END PRIVATE KEY-----"} />
        </Field>
        {keyStatus}
        {loadMsg && <Status kind={loadMsg.kind}>{loadMsg.text}</Status>}
        <PrivacyNote>The private key stays in this tab. It is not saved, not sent anywhere, and is gone when you leave the page.</PrivacyNote>
        <Segmented value={mode} onChange={setMode} options={[{ value: "single", label: "Single value" }, { value: "batch", label: "Batch" }]} />
        {mode === "single" ? (
          <Field label="Encrypted value, Base64" htmlFor="rsad-cipher" action={cipher && <LinkButton onClick={() => setCipher("")}>Clear</LinkButton>}>
            <CodeArea id="rsad-cipher" size="sm" rows={4} value={cipher} onChange={(e) => setCipher(e.target.value)} placeholder="Paste the Base64 value produced by encryptRSA" />
          </Field>
        ) : (
          <Field label="Encrypted values, one per line" htmlFor="rsad-batch" action={batch && <LinkButton onClick={() => setBatch("")}>Clear</LinkButton>}>
            <CodeArea id="rsad-batch" size="md" value={batch} onChange={(e) => setBatch(e.target.value)} placeholder="One Base64 value per line" />
          </Field>
        )}
        <Note>
          {mode === "batch" ? plural(lines.length, "value") + (lines.length > MAX_LINES ? `, the first ${MAX_LINES} are decrypted` : "") + ". " : ""}
          {key ? `A ${key.bits}-bit key expects ${plural(4 * Math.ceil(key.byteLength / 3), "Base64 char")} (${key.byteLength} bytes) per value.` : ""}
        </Note>
      </Pane>

      <Stack>
        <Pane title={mode === "single" ? "Decrypted" : "Decrypted, one per line"} actions={<CopyButton text={mode === "single" ? (single?.out ?? "") : batchOut} />}>
          {mode === "single" ? (
            <>
              <CodeArea readOnly size="sm" rows={4} value={single?.out ?? ""} aria-label="Decrypted output" placeholder="The decrypted text appears here." />
              {!key ? <Status>Add a valid private key to see the result.</Status>
                : !cipher.trim() ? <Status>Paste an encrypted value.</Status>
                : single && !single.ok ? <Status kind="err">{single.error}</Status>
                : single && (single.utf8
                  ? <Status kind="ok">Decrypted {plural(single.bytes, "byte")} of UTF-8 text.</Status>
                  : <Status kind="warn">Decrypted {plural(single.bytes, "byte")}. They are not valid UTF-8 text, so they are shown as hex.</Status>)}
            </>
          ) : (
            <>
              {rows.length > 0 ? (
                <div className="max-h-[420px] overflow-auto rounded-xl border border-line">
                  <table className="w-full border-collapse text-[13.5px]">
                    <thead className="sticky top-0 bg-sunk text-left text-[12px] text-muted">
                      <tr><th className="w-12 px-3 py-2 font-semibold">Line</th><th className="px-3 py-2 font-semibold">Result</th></tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => (
                        <tr key={r.line} className="border-t border-line align-top">
                          <td className="px-3 py-2 tabular-nums text-muted">{r.line}</td>
                          <td className={cx("px-3 py-2 break-all", r.ok ? "font-mono text-[12.5px]" : "text-red-600 dark:text-red-400")}>
                            {r.ok ? <>{r.out || <span className="text-faint">(empty)</span>}{!r.utf8 && <span className="ml-2"><Badge kind="warn">hex</Badge></span>}</> : r.error}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : <CodeArea readOnly size="sm" rows={4} value="" aria-label="Decrypted output" placeholder="The decrypted values appear here, one per line." />}
              {!key ? <Status>Add a valid private key to see the result.</Status>
                : !lines.length ? <Status>Paste encrypted values, one per line.</Status>
                : failed.length ? <Status kind="err">{failed.length === rows.length ? "No line could be decrypted." : `${plural(failed.length, "line")} failed`}: line {failed[0].line}: {failed[0].error}</Status>
                : <Status kind={hexRows.length ? "warn" : "ok"}>Decrypted {plural(rows.length, "value")}{hexRows.length ? `; ${plural(hexRows.length, "value")} are not UTF-8 and are shown as hex` : ""}. Copy gives one result per line in the same order.</Status>}
            </>
          )}
          <Figs items={[
            { label: "Key size", value: key ? key.bits + " bits" : "–" },
            { label: "Exponent", value: key ? key.e.toString() : "–" },
            { label: "Key format", value: key ? (key.format.startsWith("PKCS#8") ? "PKCS#8" : "PKCS#1") : "–" },
          ]} />
        </Pane>

        <Pane title="Matching public key"
          actions={<>
            <Segmented size="sm" value={pubView} onChange={setPubView} options={[{ value: "b64", label: "Base64" }, { value: "pem", label: "PEM" }]} />
            <Button size="sm" disabled={!pub} onClick={() => pub && openTool("rsa-encrypt", pub.b64)}><LockKeyhole />Open in RSA encrypt</Button>
          </>}>
          {pub ? (
            <ValueBlock label={pubView === "b64" ? "X.509 public key, one line" : "X.509 public key, PEM"} value={pubView === "b64" ? pub.b64 : pub.pem} filename={pubView === "pem" ? "public.pem" : undefined}
              hint="Derived from the private key. It must equal the public key the other side encrypts with, or decryption fails." />
          ) : null}
          {pub ? <KeyFingerprint spki={pub.der} label="SHA-256 fingerprint: RSA encrypt shows the same for the matching public key" /> : <Status>The public key that belongs to this private key appears here, so you can check it matches.</Status>}
        </Pane>
      </Stack>
    </Cols>
  );
}

export const rsaDecrypt: ToolDef = {
  id: "rsa-decrypt",
  cat: "security",
  name: "RSA decrypt",
  desc: "Decrypt Base64 values with a private key, RSA/ECB/PKCS1Padding.",
  keywords: "rsa private key pkcs8 pkcs1 decrypt cipher kotlin java pin password",
  icon: LockKeyholeOpen,
  detect: detectRsaDecrypt,
  component: RsaDecrypt,
};
