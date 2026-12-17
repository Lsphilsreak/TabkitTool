/**
 * RSA encrypt: same output as Kotlin String.encryptRSA(publicKey), RSA/ECB/PKCS1Padding.
 * This file is the reference example for how a tool is written (see README "Adding a tool").
 */
import { useEffect, useMemo, useState } from "react";
import { Eraser, Eye, EyeOff, Fingerprint, LockKeyhole, RefreshCw, ShieldCheck } from "lucide-react";
import { sha256 } from "@noble/hashes/sha2.js";
import type { ToolDef, ToolProps } from "../../core/types";
import { useRecord } from "../../lib/history";
import { Button, CodeArea, Cols, CopyButton, Field, Figs, LinkButton, Note, Pane, Segmented, Status, TextInput } from "../../components/ui";
import { byteLength, encryptRSA, parsePublicKey, publicKeyDer, type RsaPublicKey } from "../../lib/rsa";
import { bytesToHex, plural } from "../../lib/bytes";
import { store } from "../../lib/store";

export const SAMPLE_PUBLIC_KEY = "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAr54VzaGU2/1yLd/0oe1+3B8ASvFeLVsCVtSWEbRpxBx7t4P1LsQGrmHuZmN8BMOl+qZSZHXNqiNhLs/LotY3ZMCwj3cKYB1Xmk65vWJLvLtHmANz0zxftCZPpIiW3psJaYBODn9dQ/ISuaHxE8fW/8zsGrRTUOgkt8zlIVUqON8bzxxOrz9Vw2d9Q130HKxx7cPebboGuAkkFjraRVMaxlbZzRelmgnFmSmx5SATD8uUb7WJcpxU7eXbaTib90HU4gT1E9b+jtj2jBJoYe7Z90Uh9qfadZju54dndxWYMa6R+EG7+MF/0iBNXNZ/nXcTZmp6IPHePCe0ZoSM/MXyhQIDAQAB";

/** SHA-256 of the X.509 SubjectPublicKeyInfo DER, colon hex (same as `openssl pkey -pubin -outform der | sha256sum`). */
function fingerprint(key: RsaPublicKey): string {
  return bytesToHex(sha256(publicKeyDer(key)), ":").toUpperCase();
}

/*
 * Security rules for this tool:
 * - Nothing is pre-filled: the user pastes the public key they were given. A sample key is
 *   available only on request, and is clearly marked as test-only.
 * - Neither the key nor the values are ever saved (an old saved key from v1 is deleted).
 * - The value field is masked by default (it usually holds a PIN or password).
 * - The key fingerprint is shown so the user can check it is the right key.
 */
function RsaEncrypt({ input }: ToolProps) {
  const [keyText, setKeyText] = useState(() => (input && /PUBLIC KEY|^\s*MII/.test(input) ? input.trim() : ""));
  useRecord(keyText); // the public key only: the message may be sensitive
  const [mode, setMode] = useState<"single" | "batch">("single");
  const [plain, setPlain] = useState("");
  const [batch, setBatch] = useState("");
  const [hidden, setHidden] = useState(true);
  const [nonce, setNonce] = useState(0);

  // v1 could remember a key in localStorage; never keep one now.
  useEffect(() => { store.remove("rsa-key"); }, []);

  const parsed = useMemo((): { key: RsaPublicKey | null; error: string | null } => {
    if (!keyText.trim()) return { key: null, error: null };
    try { return { key: parsePublicKey(keyText), error: null }; } catch (e) { return { key: null, error: (e as Error).message }; }
  }, [keyText]);
  const key = parsed.key;
  const isSample = keyText.replace(/-----[A-Z ]+-----|\s/g, "") === SAMPLE_PUBLIC_KEY;
  const fp = useMemo(() => (key ? fingerprint(key) : ""), [key]);

  const values = mode === "batch" ? batch.replace(/\r/g, "").split("\n").filter((l, i, a) => l !== "" || i < a.length - 1) : [plain];
  const hasValue = values.some((v) => v !== "");
  const longest = values.reduce((m, v) => Math.max(m, byteLength(v)), 0);

  const result = useMemo((): { out: string; error: string | null } => {
    if (!key || !hasValue) return { out: "", error: null };
    try {
      return { out: values.map((v, i) => { try { return encryptRSA(v, key); } catch (e) { throw new Error((mode === "batch" ? `Line ${i + 1}: ` : "") + (e as Error).message); } }).join("\n"), error: null };
    } catch (e) { return { out: "", error: (e as Error).message }; }
    // nonce re-runs the random padding on "Encrypt again"
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, mode, plain, batch, nonce]);

  const clearAll = () => { setPlain(""); setBatch(""); };

  let keyStatus;
  if (!keyText.trim()) keyStatus = <Status>Paste the public key you were given (Base64 or PEM).</Status>;
  else if (parsed.error) keyStatus = <Status kind="err">{parsed.error}</Status>;
  else if (key && isSample) keyStatus = <Status kind="warn">Sample key for testing only. Do not use it for real customer data.</Status>;
  else if (key && key.bits < 2048) keyStatus = <Status kind="warn">This key is only {key.bits} bits. Keys under 2048 bits are not considered secure; ask for a 2048-bit or larger key.</Status>;
  else if (key) keyStatus = <Status kind={key.javaCompatible ? "ok" : "warn"}>Valid RSA public key, {key.bits} bits, {key.format}.{!key.javaCompatible && " Java's X509EncodedKeySpec needs the BEGIN PUBLIC KEY form."}</Status>;

  return (
    <Cols>
      <Pane title="Input">
        <Field label="Public key" htmlFor="rsa-key"
          action={keyText ? <LinkButton onClick={() => setKeyText("")}>Clear</LinkButton> : <LinkButton onClick={() => setKeyText(SAMPLE_PUBLIC_KEY)}>Use sample key</LinkButton>}>
          <CodeArea id="rsa-key" size="sm" rows={5} value={keyText} onChange={(e) => setKeyText(e.target.value)}
            placeholder={"Paste the public key here, for example\nMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA…\nor a -----BEGIN PUBLIC KEY----- block"} />
        </Field>
        {keyStatus}
        {key && (
          <div className="flex flex-col gap-1 rounded-xl border border-line bg-sunk px-3.5 py-2.5">
            <span className="flex items-center gap-1.5 text-[12px] font-semibold text-muted"><Fingerprint className="size-3.5" />SHA-256 fingerprint: check it matches the key owner's</span>
            <code className="font-mono text-[12px] leading-relaxed break-all">{fp}</code>
          </div>
        )}
        <Segmented value={mode} onChange={setMode} options={[{ value: "single", label: "Single value" }, { value: "batch", label: "Batch" }]} />
        {mode === "single" ? (
          <Field label="Text to encrypt" htmlFor="rsa-plain"
            action={<LinkButton onClick={() => setHidden(!hidden)}>{hidden ? <><Eye className="mr-1 inline size-3.5" />Show</> : <><EyeOff className="mr-1 inline size-3.5" />Hide</>}</LinkButton>}>
            <TextInput id="rsa-plain" mono type={hidden ? "password" : "text"} autoComplete="new-password" data-1p-ignore data-lpignore="true"
              value={plain} onChange={(e) => setPlain(e.target.value)} placeholder="PIN, password or other value" />
          </Field>
        ) : (
          <Field label="Values, one per line" htmlFor="rsa-batch">
            <CodeArea id="rsa-batch" size="sm" rows={5} value={batch} onChange={(e) => setBatch(e.target.value)} placeholder={"value 1\nvalue 2\nvalue 3"} />
          </Field>
        )}
        <Note>
          {hasValue ? <>{mode === "batch" ? plural(values.length, "value") + ", longest " : ""}{plural(longest, "byte")}{key ? ` of ${key.maxInputBytes} allowed` : ""}. </> : null}
          <ShieldCheck className="mr-1 inline size-3.5 -translate-y-px text-emerald-600 dark:text-emerald-400" />
          Encrypted in this tab. The key and values are never saved or sent anywhere.
        </Note>
      </Pane>

      <Pane title={mode === "single" ? "Encrypted, Base64" : "Encrypted, one per line"}
        actions={<>
          <Button onClick={() => setNonce(nonce + 1)} disabled={!result.out}><RefreshCw />Encrypt again</Button>
          <Button onClick={clearAll} disabled={!hasValue}><Eraser />Clear</Button>
          <CopyButton text={result.out} />
        </>}>
        <CodeArea readOnly size="md" value={result.out} aria-label="Encrypted output" placeholder="The encrypted value appears here." />
        {!key ? <Status>Add a valid public key to see the result.</Status>
          : !hasValue ? <Status>Type a value to encrypt.</Status>
          : result.error ? <Status kind="err">{result.error}</Status>
          : <Status kind="ok">{mode === "batch" ? `Encrypted ${plural(values.length, "line")}, one result per line in the same order.` : `Encrypted ${plural(longest, "byte")}.`}</Status>}
        <Figs items={[
          { label: "Key size", value: key ? key.bits + " bits" : "–" },
          { label: "Exponent", value: key ? key.e.toString() : "–" },
          { label: "Max input", value: key ? plural(key.maxInputBytes, "byte") : "–" },
          { label: "Output length", value: key ? plural(4 * Math.ceil(key.byteLength / 3), "char") : "–" },
        ]} />
        <Note>The output changes on every run because PKCS#1 v1.5 adds random padding. Java and Kotlin do the same, and the private key decrypts every result. Matches <code>Cipher.getInstance("RSA/ECB/PKCS1Padding")</code> with an X.509 key and UTF-8 input.</Note>
      </Pane>
    </Cols>
  );
}

export const rsaEncrypt: ToolDef = {
  id: "rsa-encrypt",
  cat: "security",
  name: "RSA encrypt",
  desc: "Encrypt text with a public key, RSA/ECB/PKCS1Padding, Base64 out.",
  keywords: "rsa public key pkcs1 encrypt cipher kotlin java pin password",
  icon: LockKeyhole,
  sample: { label: "RSA public key", text: "-----BEGIN PUBLIC KEY-----\n" + SAMPLE_PUBLIC_KEY.match(/.{1,64}/g)!.join("\n") + "\n-----END PUBLIC KEY-----" },
  detect(text) {
    const t = text.trim();
    if (/-----BEGIN (RSA )?PUBLIC KEY-----/.test(t)) {
      try { const k = parsePublicKey(t); return { score: 0.8, note: `RSA ${k.bits}-bit public key: encrypt values with it` }; } catch { return null; }
    }
    if (/^MII[A-Za-z0-9+/=\s]{100,}$/.test(t)) {
      try { const k = parsePublicKey(t); return { score: 0.8, note: `RSA ${k.bits}-bit public key: encrypt values with it` }; } catch { return null; }
    }
    return null;
  },
  component: RsaEncrypt,
};
