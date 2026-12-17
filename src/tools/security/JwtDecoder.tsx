/** JWT decoder: header, payload, claims with times, signature check (WebCrypto) and an HS* encoder. */
import { useEffect, useMemo, useState } from "react";
import { ArrowLeftRight, Eye, EyeOff, Ticket } from "lucide-react";
import type { ToolDef, ToolProps } from "../../core/types";
import { useRecord } from "../../lib/history";
import { Badge, Button, CodeArea, Cols, CopyButton, Field, LinkButton, Note, Output, Pane, Segmented, Stack, Status, TextInput, cx } from "../../components/ui";
import { plural, utf8Encode } from "../../lib/bytes";
import {
  algFamily, claims, decodeJwt, detectJwt, jsonError, secretBytes, signJwt, timeStatus, verifyJwt,
  type Claim, type DecodedJwt, type SecretFormat, type TimeStatus, type SignAlg, type VerifyResult,
} from "./jwt";
import { SAMPLE_JWT, SAMPLE_SECRET } from "./jwtSample";
import { PrivacyNote, SubHead, ValidityBadge } from "./parts";

const SECRET_FORMATS: { value: SecretFormat; label: string }[] = [{ value: "text", label: "Text" }, { value: "base64", label: "Base64" }, { value: "hex", label: "Hex" }];

const VERIFY_BADGE: Record<VerifyResult["state"], { kind: "ok" | "err" | "neutral" | "warn"; label: string }> = {
  verified: { kind: "ok", label: "Verified" },
  invalid: { kind: "err", label: "Invalid signature" },
  unchecked: { kind: "neutral", label: "Not checked" },
  error: { kind: "warn", label: "Not checked" },
};

/** Token with coloured parts, like the decoder shows it. */
function ColoredToken({ token }: { token: string }) {
  const [h, p, s] = token.split(".");
  return (
    <Output className="min-h-24">
      <span className="text-rose-600 dark:text-rose-400">{h}</span><span className="text-faint">.</span>
      <span className="text-violet-600 dark:text-violet-400">{p}</span><span className="text-faint">.</span>
      <span className="text-sky-600 dark:text-sky-400">{s}</span>
    </Output>
  );
}

function SecretInput({ id, value, onChange, format, onFormat, hint }: { id: string; value: string; onChange: (v: string) => void; format: SecretFormat; onFormat: (f: SecretFormat) => void; hint?: string }) {
  const [shown, setShown] = useState(false);
  return (
    <Field label="Secret" htmlFor={id} hint={hint}
      action={<span className="flex items-center gap-2">
        <Segmented size="sm" value={format} onChange={onFormat} options={SECRET_FORMATS} />
        <LinkButton onClick={() => setShown(!shown)}>{shown ? <><EyeOff className="mr-1 inline size-3.5" />Hide</> : <><Eye className="mr-1 inline size-3.5" />Show</>}</LinkButton>
      </span>}>
      <TextInput id={id} mono type={shown ? "text" : "password"} value={value} onChange={(e) => onChange(e.target.value)} placeholder={format === "text" ? "The HMAC secret" : format === "base64" ? "Base64-encoded secret" : "Hex-encoded secret"} />
    </Field>
  );
}

function ClaimTime({ c, status }: { c: Claim; status: TimeStatus["status"] }) {
  return (
    <span className="flex flex-col gap-0.5 text-[13px]">
      <span className={cx("font-semibold", c.key === "exp" && status === "expired" && "text-red-600 dark:text-red-400", c.key === "nbf" && status === "not-yet" && "text-amber-700 dark:text-amber-400")}>
        {c.key === "exp" ? (status === "expired" ? "Expired " : "Expires ") : ""}{c.time!.relative}
      </span>
      <span className="text-muted sm:whitespace-nowrap">{c.time!.utc}</span>
      <span className="text-muted sm:whitespace-nowrap">{c.time!.local}</span>
    </span>
  );
}

function Claims({ d, now }: { d: DecodedJwt; now: number }) {
  const list = useMemo(() => claims(d.payload, now), [d, now]);
  const ts = timeStatus(d.payload, now);
  return (
    <Pane title="Claims" actions={ts.status === "no-exp" ? <Badge kind="warn">No expiry</Badge> : <><span className="text-[13.5px] text-muted">{ts.note[0].toUpperCase() + ts.note.slice(1)}</span><ValidityBadge v={ts.status} /></>}>
      {!list.length ? <Status>The payload is not a JSON object, so there are no claims.</Status> : (
        <div className="overflow-x-auto rounded-xl border border-line">
          <table className="w-full border-collapse text-[13.5px]">
            <thead className="bg-sunk text-left text-[12px] text-muted">
              <tr><th className="px-3.5 py-2 font-semibold">Claim</th><th className="px-3.5 py-2 font-semibold">Value</th><th className="hidden px-3.5 py-2 font-semibold sm:table-cell">Time</th></tr>
            </thead>
            <tbody>
              {list.map((c) => (
                <tr key={c.key} className="border-t border-line align-top">
                  <td className="whitespace-nowrap px-3.5 py-2.5">
                    <code className="font-mono text-[12.5px] font-semibold">{c.key}</code>
                    {c.label && <span className="block text-[12px] text-muted">{c.label}</span>}
                  </td>
                  <td className="px-3.5 py-2.5">
                    <span className="font-mono text-[12.5px] break-all">{c.text}</span>
                    {c.time && <span className="mt-1.5 block sm:hidden"><ClaimTime c={c} status={ts.status} /></span>}
                  </td>
                  <td className="hidden px-3.5 py-2.5 text-[13px] sm:table-cell">
                    {c.time ? <ClaimTime c={c} status={ts.status} /> : <span className="text-faint">–</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Pane>
  );
}

function Decode({ token, setToken: set, seed }: { token: string; setToken: (t: string) => void; seed: { secret: string; format: SecretFormat } }) {
  const [secret, setSecret] = useState(seed.secret);
  const [secretFormat, setSecretFormat] = useState<SecretFormat>(seed.format);
  // the sample secret only belongs to the sample token
  const setToken = (t: string) => { set(t); if (t !== SAMPLE_JWT && secret === SAMPLE_SECRET && secretFormat === "text") setSecret(""); };
  const [pubKey, setPubKey] = useState("");
  const [result, setResult] = useState<VerifyResult | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(t);
  }, []);

  const decoded = useMemo((): { d: DecodedJwt | null; error: string | null } => {
    if (!token.trim()) return { d: null, error: null };
    try { return { d: decodeJwt(token), error: null }; } catch (e) { return { d: null, error: (e as Error).message }; }
  }, [token]);
  const d = decoded.d;
  const fam = d ? algFamily(d.alg) : null;
  const keyInput = fam === "HS" ? secret : pubKey;

  useEffect(() => {
    if (!d) { setResult(null); return; }
    let live = true;
    verifyJwt(d, keyInput, secretFormat).then((r) => { if (live) setResult(r); }, (e) => { if (live) setResult({ state: "error", message: String(e) }); });
    return () => { live = false; };
  }, [d, keyInput, secretFormat]);

  const badge = result ? VERIFY_BADGE[result.state] : VERIFY_BADGE.unchecked;

  return (
    <Stack>
      <Cols>
        <Stack>
          <Pane title="Token">
            <Field label="Encoded JWT" htmlFor="jwt-token"
              action={<span className="flex items-center gap-1">
                {token !== SAMPLE_JWT && <LinkButton onClick={() => { setToken(SAMPLE_JWT); setSecret(SAMPLE_SECRET); setSecretFormat("text"); }}>Load sample</LinkButton>}
                <LinkButton onClick={() => setToken("")}>Clear</LinkButton>
              </span>}>
              <CodeArea id="jwt-token" size="md" value={token} onChange={(e) => setToken(e.target.value)} placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOi…" className="break-all" />
            </Field>
            {!token.trim() ? <Status>Paste a JWT. "Bearer " prefixes, quotes and line breaks are removed.</Status>
              : decoded.error ? <Status kind="err">{decoded.error}</Status>
              : d && <Status kind={fam === "none" ? "warn" : "ok"}>{fam === "none" ? 'Unsigned JWT: "alg" is "none".' : `Valid JWT structure, signed with ${d.alg}.`}{!d.payloadIsJson && " The payload is not a JSON object."}</Status>}
          </Pane>

          <Pane title="Signature" actions={d && <Badge kind={badge.kind}>{badge.label}</Badge>}>
            {!d ? <Status>Paste a valid token to check its signature.</Status> : (
              <>
                {fam === "HS" && (
                  <SecretInput id="jwt-secret" value={secret} onChange={setSecret} format={secretFormat} onFormat={setSecretFormat}
                    hint={token === SAMPLE_JWT ? `The sample token is signed with the secret "${SAMPLE_SECRET}".` : undefined} />
                )}
                {(fam === "RS" || fam === "PS" || fam === "ES" || fam === "EdDSA") && (
                  <Field label="Public key" htmlFor="jwt-pub" action={pubKey && <LinkButton onClick={() => setPubKey("")}>Clear</LinkButton>}>
                    <CodeArea id="jwt-pub" size="sm" rows={5} value={pubKey} onChange={(e) => setPubKey(e.target.value)}
                      placeholder={"PEM (BEGIN PUBLIC KEY or CERTIFICATE), one-line Base64, a JWK or a JWKS ({\"keys\": [...]})"} />
                  </Field>
                )}
                {result && <Status kind={result.state === "verified" ? "ok" : result.state === "invalid" || result.state === "error" ? "err" : fam === "none" ? "warn" : "info"}>{result.message}</Status>}
                {result?.note && <Status kind={/bits/.test(result.note) ? "warn" : "info"}>{result.note}</Status>}
                <div className="flex flex-col gap-1.5">
                  <SubHead right={<CopyButton size="sm" variant="secondary" text={d.parts[2]} />}>Signature, Base64URL <span className="font-normal text-muted">({plural(d.signature.length, "byte")})</span></SubHead>
                  <Output className="min-h-0 text-sky-700 dark:text-sky-300">{d.parts[2] || <span className="text-faint">(empty)</span>}</Output>
                </div>
                {fam !== "none" && <PrivacyNote>Secrets and keys stay in this tab and are not saved. The check runs with WebCrypto in your browser.</PrivacyNote>}
              </>
            )}
          </Pane>
        </Stack>

        <Stack>
          <Pane title="Header" actions={<>
            {d && <Badge kind={fam === "none" ? "warn" : "brand"}>{d.alg}</Badge>}
            {d && typeof d.header.typ === "string" && <Badge>{d.header.typ}</Badge>}
            <CopyButton size="sm" variant="secondary" text={d?.headerText ?? ""} />
          </>}>
            <Output className="text-rose-700 dark:text-rose-300">{d?.headerText ?? ""}</Output>
          </Pane>
          <Pane title="Payload" actions={<CopyButton size="sm" variant="secondary" text={d?.payloadText ?? ""} />}>
            <Output className="max-h-[480px] text-violet-700 dark:text-violet-300">{d?.payloadText ?? ""}</Output>
          </Pane>
        </Stack>
      </Cols>
      {d && d.payloadIsJson && <Claims d={d} now={now} />}
    </Stack>
  );
}

const pretty = (o: unknown) => JSON.stringify(o, null, 2);

function Encode({ onOpen, from }: { onOpen: (t: string, seed: { secret: string; format: SecretFormat }) => void; from: DecodedJwt | null }) {
  const nowS = () => Math.floor(Date.now() / 1000);
  const [header, setHeader] = useState(() => pretty({ alg: "HS256", typ: "JWT" }));
  const [payload, setPayload] = useState(() => {
    const t = nowS();
    return pretty({ iss: "https://auth.example-bank.com.kh", sub: "u_10293847", aud: "mobile-banking", iat: t, exp: t + 3600, name: "Sok Dara", roles: ["customer"] });
  });
  const [alg, setAlg] = useState<SignAlg>("HS256");
  const [secret, setSecret] = useState(SAMPLE_SECRET);
  const [secretFormat, setSecretFormat] = useState<SecretFormat>("text");
  const [msg, setMsg] = useState<string | null>(null);

  const out = useMemo((): { token: string; error: string | null } => {
    try {
      const key = alg === "none" ? new Uint8Array() : secretBytes(secret, secretFormat);
      if (alg !== "none" && !key.length) return { token: "", error: "Enter a secret to sign the token." };
      return { token: signJwt(header, payload, alg, key), error: null };
    } catch (e) { return { token: "", error: (e as Error).message }; }
  }, [header, payload, alg, secret, secretFormat]);

  const editPayload = (fn: (o: Record<string, unknown>) => void) => {
    try {
      const o = JSON.parse(payload);
      if (!o || typeof o !== "object" || Array.isArray(o)) throw new Error("not an object");
      fn(o); setPayload(pretty(o)); setMsg(null);
    } catch (e) { setMsg("Fix the payload JSON first. " + jsonError(payload, e)); }
  };
  const bits = alg === "none" ? 0 : Number(alg.slice(2));
  let keyLen = 0;
  try { keyLen = secretBytes(secret, secretFormat).length; } catch { /* shown in status */ }

  return (
    <Cols>
      <Pane title="Header and payload"
        actions={from && <LinkButton onClick={() => { setHeader(from.headerText); if (from.payloadIsJson) setPayload(from.payloadText); }}>Copy from decoder</LinkButton>}>
        <Field label="Header, JSON" htmlFor="jwte-header" hint='"alg" is set from the algorithm below.'>
          <CodeArea id="jwte-header" size="sm" rows={4} value={header} onChange={(e) => setHeader(e.target.value)} />
        </Field>
        <Field label="Payload, JSON" htmlFor="jwte-payload"
          action={<span className="flex flex-wrap items-center gap-0.5">
            <LinkButton onClick={() => editPayload((o) => { o.iat = nowS(); })}>iat now</LinkButton>
            <LinkButton onClick={() => editPayload((o) => { o.exp = nowS() + 3600; })}>exp +1 h</LinkButton>
            <LinkButton onClick={() => editPayload((o) => { o.exp = nowS() + 86400; })}>exp +1 day</LinkButton>
          </span>}>
          <CodeArea id="jwte-payload" size="md" value={payload} onChange={(e) => setPayload(e.target.value)} />
        </Field>
        {msg && <Status kind="err">{msg}</Status>}
        <Field label="Algorithm">
          <Segmented value={alg} onChange={setAlg} options={(["HS256", "HS384", "HS512", "none"] as SignAlg[]).map((a) => ({ value: a, label: a }))} />
        </Field>
        {alg !== "none" && <SecretInput id="jwte-secret" value={secret} onChange={setSecret} format={secretFormat} onFormat={setSecretFormat}
          hint={keyLen && keyLen * 8 < bits ? `The secret is ${keyLen * 8} bits; ${alg} should use at least ${bits} bits.` : "Not saved. Use a long random secret in production."} />}
      </Pane>
      <Pane title="Signed token" actions={<>
        <Button size="sm" disabled={!out.token} onClick={() => onOpen(out.token, { secret: alg === "none" ? "" : secret, format: secretFormat })}><ArrowLeftRight />Open in decoder</Button>
        <CopyButton text={out.token} />
      </>}>
        {out.token ? <ColoredToken token={out.token} /> : <Output className="min-h-24 text-faint">The token appears here.</Output>}
        {out.error ? <Status kind="err">{out.error}</Status>
          : alg === "none" ? <Status kind="warn">Unsigned token. Servers must reject "alg": "none"; use it only to test that they do.</Status>
          : <Status kind="ok">Signed with {alg}, {plural(out.token.length, "char")}.</Status>}
        <Note>The token is built as Base64URL(header) . Base64URL(payload) . Base64URL(HMAC of the first two parts), with compact JSON. {utf8Encode(payload).length > 4096 ? "Large payloads make large headers; keep tokens small." : ""}</Note>
      </Pane>
    </Cols>
  );
}

function JwtDecoder({ input }: ToolProps) {
  const [tab, setTab] = useState<"decode" | "encode">("decode");
  const [token, setToken] = useState(() => (input && detectJwt(input) ? input.trim() : SAMPLE_JWT));
  useRecord(token, { secret: true });
  const [seed, setSeed] = useState<{ secret: string; format: SecretFormat }>(() => ({ secret: token === SAMPLE_JWT ? SAMPLE_SECRET : "", format: "text" }));
  const current = useMemo(() => { try { return decodeJwt(token); } catch { return null; } }, [token]);
  return (
    <Stack>
      <Segmented value={tab} onChange={setTab} options={[{ value: "decode", label: "Decode and verify" }, { value: "encode", label: "Encode" }]} />
      {tab === "decode"
        ? <Decode token={token} setToken={setToken} seed={seed} />
        : <Encode from={current} onOpen={(t, s) => { setToken(t); setSeed(s); setTab("decode"); }} />}
    </Stack>
  );
}

export const jwtDecoder: ToolDef = {
  id: "jwt-decoder",
  cat: "security",
  name: "JWT decoder",
  desc: "Read a JWT's header, payload and expiry, and verify its signature.",
  keywords: "jwt json web token jws bearer decode verify claims exp hs256 rs256 es256 sign encode oauth oidc",
  icon: Ticket,
  sample: { label: "JWT", text: SAMPLE_JWT },
  detect: (text) => detectJwt(text),
  component: JwtDecoder,
};
