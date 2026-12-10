/** RSA key generator: WebCrypto key pairs in the formats Kotlin/Java (X.509 + PKCS#8) and OpenSSL (PKCS#1) use. */
import { useEffect, useMemo, useRef, useState } from "react";
import { FlaskConical, KeyRound, LockKeyhole, LockKeyholeOpen, RefreshCw } from "lucide-react";
import type { ToolDef, ToolProps } from "../../core/types";
import { useApp } from "../../core/app";
import { Button, Cols, Figs, Note, Pane, Segmented, Stack, Status } from "../../components/ui";
import { plural } from "../../lib/bytes";
import { generateRsaPair, keyFormats, kotlinSnippet, testPair, KEY_SIZES, type KeyFormats, type KeyPair, type KeySize } from "./keygen";
import { KeyFingerprint, PrivacyNote, Spinner, ValueBlock } from "./parts";

type PubView = "b64" | "pem" | "pkcs1";
type PrivView = "b64" | "pem" | "pkcs1";

const PUB_VIEWS: Record<PubView, { label: string; title: string; file: string; hint: string }> = {
  b64: { label: "Base64", title: "X.509 public key, one line", file: "public_key_base64.txt", hint: "What Kotlin's X509EncodedKeySpec and the RSA encrypt tool expect. Give this to the app that encrypts." },
  pem: { label: "PEM", title: "X.509 public key, PEM", file: "public_key.pem", hint: "BEGIN PUBLIC KEY (SubjectPublicKeyInfo). OpenSSL, Node, Go and most libraries read this." },
  pkcs1: { label: "PKCS#1", title: "PKCS#1 public key, PEM", file: "public_key_pkcs1.pem", hint: "BEGIN RSA PUBLIC KEY. Older OpenSSL tools use this; Java's X509EncodedKeySpec does not accept it." },
};
const PRIV_VIEWS: Record<PrivView, { label: string; title: string; file: string; hint: string }> = {
  b64: { label: "Base64", title: "PKCS#8 private key, one line", file: "private_key_base64.txt", hint: "What Kotlin's PKCS8EncodedKeySpec expects after Base64 decoding." },
  pem: { label: "PEM", title: "PKCS#8 private key, PEM", file: "private_key.pem", hint: "BEGIN PRIVATE KEY. The standard form for Java, OpenSSL 3 and Node." },
  pkcs1: { label: "PKCS#1", title: "PKCS#1 private key, PEM", file: "private_key_pkcs1.pem", hint: "BEGIN RSA PRIVATE KEY (traditional OpenSSL). Java needs PKCS#8 instead." },
};

function RsaKeygen(_: ToolProps) {
  const { openTool } = useApp();
  const [size, setSize] = useState<KeySize>(2048);
  const [pair, setPair] = useState<KeyPair | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [test, setTest] = useState<{ ok: boolean; message: string } | null>(null);
  const [pubView, setPubView] = useState<PubView>("b64");
  const [privView, setPrivView] = useState<PrivView>("pem");
  const run = useRef(0);

  const generate = async (bits: number) => {
    const id = ++run.current;
    setBusy(bits); setError(null); setTest(null);
    try {
      const p = await generateRsaPair(bits);
      if (id === run.current) setPair(p);
    } catch (e) {
      if (id === run.current) setError((e as Error).message);
    } finally {
      if (id === run.current) setBusy(null);
    }
  };

  // generate once on load (the ref guard keeps React's dev double-effect from making two)
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void generate(2048);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const f = useMemo((): KeyFormats | null => (pair ? keyFormats(pair) : null), [pair]);
  const pubValue = f ? { b64: f.publicB64, pem: f.publicPem, pkcs1: f.publicPkcs1Pem }[pubView] : "";
  const privValue = f ? { b64: f.privateB64, pem: f.privatePem, pkcs1: f.privatePkcs1Pem }[privView] : "";
  const k = pair ? pair.bits / 8 : 0;

  return (
    <Stack>
      <Pane title="Key pair"
        actions={<>
          <Button disabled={!f || busy != null} onClick={() => f && setTest(testPair(f))}><FlaskConical />Test the pair</Button>
          <Button variant="primary" disabled={busy != null} onClick={() => generate(size)}>{busy != null ? <Spinner /> : <RefreshCw />}Generate new pair</Button>
        </>}>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <span id="kg-size" className="text-[13.5px] font-semibold">Key size</span>
          <div aria-labelledby="kg-size">
            <Segmented value={String(size) as `${KeySize}`} onChange={(v) => { const n = Number(v) as KeySize; setSize(n); void generate(n); }}
              options={KEY_SIZES.map((s) => ({ value: String(s) as `${KeySize}`, label: `${s} bits` }))} />
          </div>
        </div>
        {busy != null ? <Status><span className="inline-flex items-center gap-2"><Spinner />Generating a {busy}-bit pair{busy >= 4096 ? ". This can take a few seconds" : ""}…</span></Status>
          : error ? <Status kind="err">{error}</Status>
          : pair && <Status kind="ok">Generated a {pair.bits}-bit pair in {pair.ms.toLocaleString("en-US")} ms with WebCrypto, public exponent 65537.</Status>}
        {size === 1024 && <Status kind="warn">1024-bit keys are weak and can be broken. Use them only for tests; use 2048 bits or more for anything real.</Status>}
        {test && <Status kind={test.ok ? "ok" : "err"}>{test.message}</Status>}
        <Figs items={[
          { label: "Key size", value: pair ? `${pair.bits} bits` : "–" },
          { label: "Max input", value: pair ? plural(k - 11, "byte") : "–" },
          { label: "Encrypted length", value: pair ? plural(4 * Math.ceil(k / 3), "char") : "–" },
          { label: "Padding", value: "PKCS#1 v1.5" },
        ]} />
      </Pane>

      <Cols>
        <Pane title="Public key"
          actions={<Segmented size="sm" value={pubView} onChange={setPubView} options={(Object.keys(PUB_VIEWS) as PubView[]).map((v) => ({ value: v, label: PUB_VIEWS[v].label }))} />}>
          {f ? <ValueBlock label={PUB_VIEWS[pubView].title} value={pubValue} filename={PUB_VIEWS[pubView].file} hint={PUB_VIEWS[pubView].hint} />
            : <Status>{busy != null ? "Generating…" : "Generate a pair to see the public key."}</Status>}
          {pair && <KeyFingerprint spki={pair.spki} label="SHA-256 fingerprint of the public key" />}
          <div><Button size="sm" disabled={!f} onClick={() => f && openTool("rsa-encrypt", f.publicB64)}><LockKeyhole />Open in RSA encrypt</Button></div>
        </Pane>
        <Pane title="Private key"
          actions={<Segmented size="sm" value={privView} onChange={setPrivView} options={(Object.keys(PRIV_VIEWS) as PrivView[]).map((v) => ({ value: v, label: PRIV_VIEWS[v].label }))} />}>
          {f ? <ValueBlock label={PRIV_VIEWS[privView].title} value={privValue} filename={PRIV_VIEWS[privView].file} hint={PRIV_VIEWS[privView].hint} />
            : <Status>{busy != null ? "Generating…" : "Generate a pair to see the private key."}</Status>}
          <PrivacyNote>Generated in this browser. The private key is not saved anywhere; copy or download it now if you need it.</PrivacyNote>
          <div><Button size="sm" disabled={!f} onClick={() => f && openTool("rsa-decrypt", f.privatePem)}><LockKeyholeOpen />Open in RSA decrypt</Button></div>
        </Pane>
      </Cols>

      <Pane title="Use in Kotlin">
        {f ? <ValueBlock label="KeyFactory with X509EncodedKeySpec and PKCS8EncodedKeySpec" value={kotlinSnippet(f.publicB64)} />
          : <Status>The snippet appears once a pair is generated.</Status>}
        <Note>Same padding as the RSA encrypt and RSA decrypt tools: <code>RSA/ECB/PKCS1Padding</code>, UTF-8 text, Base64 output. Load the private key from your secret store, never from source code.</Note>
      </Pane>
    </Stack>
  );
}

export const rsaKeygen: ToolDef = {
  id: "rsa-keygen",
  cat: "security",
  name: "RSA key generator",
  desc: "New RSA key pairs as X.509, PKCS#8 and PKCS#1, PEM or Base64.",
  keywords: "rsa generate key pair keygen public private pkcs8 pkcs1 x509 pem kotlin java openssl 2048 4096",
  icon: KeyRound,
  component: RsaKeygen,
};
