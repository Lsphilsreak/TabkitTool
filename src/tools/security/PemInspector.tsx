/** PEM & cert inspector: certificates, chains, CSRs and keys as readable cards, plus the raw ASN.1 tree. */
import { useMemo, useRef, useState, type ReactNode } from "react";
import { FileBadge, FolderOpen, KeyRound, LockKeyhole } from "lucide-react";
import type { ToolDef, ToolProps } from "../../core/types";
import { useRecord } from "../../lib/history";
import { useApp } from "../../core/app";
import { Badge, Button, CodeArea, Cols, Field, KV, LinkButton, Pane, Stack, Status, cx } from "../../components/ui";
import { b64ToBytes, bytesToB64, plural } from "../../lib/bytes";
import { local, relative, utc, validity } from "./fmt";
import { PrivacyNote, Collapsible, ValidityBadge, ValueBlock } from "./parts";
import { SAMPLE_CERT } from "./pemSample";
import {
  asn1Tree, firstCertificate, inspect, parseCertificate, publicKeyOf, shortName,
  type Block, type Certificate, type KeyInfo, type NameAttr, type TreeNode,
} from "./x509";

const KIND_LABEL: Record<Block["kind"], string> = {
  certificate: "Certificate", csr: "Certificate request (CSR)", "public-key": "Public key", "private-key": "Private key",
  "encrypted-key": "Encrypted private key", crl: "Revocation list (CRL)", unknown: "DER data",
};

function Name({ attrs }: { attrs: NameAttr[] }) {
  if (!attrs.length) return <span className="text-faint">(empty)</span>;
  return (
    <span className="flex flex-col gap-1 sm:grid sm:grid-cols-[auto_1fr] sm:gap-x-3 sm:gap-y-0.5">
      {attrs.map((a, i) => (
        <span key={i} className="flex flex-col sm:contents">
          <span className="text-[12px] text-muted sm:whitespace-nowrap sm:text-[13.5px]" title={a.oid}>{a.label}</span>
          <span className="break-words">{a.value}</span>
        </span>
      ))}
    </span>
  );
}

function Chips({ items, mono }: { items: string[]; mono?: boolean }) {
  return (
    <span className="flex flex-wrap gap-1.5">
      {items.map((s, i) => <span key={i} className={cx("rounded-md border border-line bg-sunk px-1.5 py-0.5 text-[12.5px]", mono && "font-mono")}>{s}</span>)}
    </span>
  );
}

const Mono = ({ children }: { children: ReactNode }) => <span className="font-mono text-[12.5px] break-all">{children}</span>;

function keyRows(k: KeyInfo): [ReactNode, ReactNode][] {
  const rows: [ReactNode, ReactNode][] = [["Public key", <b key="k">{k.summary}</b>]];
  if (k.exponent != null) rows.push(["Exponent", k.exponent.toString()]);
  if (k.type === "RSA" && k.bits && k.bits < 2048) rows.push(["Strength", <Badge key="w" kind="warn">Weak: below 2048 bits</Badge>]);
  return rows;
}

function When({ d, now }: { d: Date; now: number }) {
  return (
    <span className="flex flex-col">
      <span>{utc(d)} <span className="text-muted">({relative(d.getTime(), now)})</span></span>
      <span className="text-[12.5px] text-muted">{local(d)}</span>
    </span>
  );
}

function CertDetails({ c, now, issuerOf }: { c: Certificate; now: number; issuerOf: string | null }) {
  const left: [ReactNode, ReactNode][] = [
    ["Subject", <Name key="s" attrs={c.subject} />],
    ["Issuer", c.selfSigned ? <span key="i" className="text-muted">Same as subject (self-signed)</span> : <span key="i" className="flex flex-col gap-1"><Name attrs={c.issuer} />{issuerOf && <span className="text-[12.5px] text-muted">{issuerOf}</span>}</span>],
    ["Not before", <When key="nb" d={c.notBefore} now={now} />],
    ["Not after", <When key="na" d={c.notAfter} now={now} />],
    ["Serial", <Mono key="se">{c.serialHex}</Mono>],
    ["Signature", c.sigAlg],
    ["Version", `v${c.version}`],
  ];
  const right: [ReactNode, ReactNode][] = [...keyRows(c.key)];
  if (c.san.length) right.push(["Alt names", <Chips key="san" items={c.san} mono />]);
  if (c.keyUsage) right.push(["Key usage", <Chips key="ku" items={c.keyUsage} />]);
  if (c.extKeyUsage) right.push(["Extended usage", <Chips key="eku" items={c.extKeyUsage} />]);
  right.push(["CA", c.basicConstraints ? `${c.basicConstraints.ca ? "Yes" : "No"}${c.basicConstraints.pathLen != null ? `, path length ${c.basicConstraints.pathLen}` : ""}` : <span className="text-muted">Not stated (no basic constraints)</span>]);
  if (c.ski) right.push(["Subject key ID", <Mono key="ski">{c.ski}</Mono>]);
  if (c.aki) right.push(["Authority key ID", <Mono key="aki">{c.aki}</Mono>]);
  right.push(["SHA-1", <Mono key="f1">{c.sha1}</Mono>], ["SHA-256", <Mono key="f2">{c.sha256}</Mono>]);
  return <Cols><KV rows={left} /><KV rows={right} /></Cols>;
}

function Extensions({ list }: { list: Certificate["extensions"] }) {
  return (
    <Collapsible title={<>All extensions <span className="font-normal text-muted">({list.length})</span></>}>
      {() => (
        <KV rows={list.map((e) => [
          <span key="n" className="flex flex-col"><span>{e.name}</span>{e.name !== e.oid && <span className="font-mono text-[11.5px] font-normal">{e.oid}</span>}{e.critical && <span className="mt-1"><Badge kind="warn">critical</Badge></span>}</span>,
          e.text.length ? <span key="v" className="flex flex-col gap-0.5">{e.text.map((t, i) => <span key={i} className="break-all">{t}</span>)}</span>
            : <Mono key="v">{bytesToB64(e.der).slice(0, 160)}{e.der.length > 120 ? "…" : ""}</Mono>,
        ])} />
      )}
    </Collapsible>
  );
}

function Tree({ node }: { node: TreeNode }) {
  const color = node.name === "SEQUENCE" || node.name === "SET" ? "text-indigo-600 dark:text-indigo-400"
    : node.name === "OBJECT IDENTIFIER" ? "text-amber-700 dark:text-amber-400"
    : node.name.startsWith("[") ? "text-violet-600 dark:text-violet-400" : "text-emerald-700 dark:text-emerald-400";
  return (
    <li className="min-w-0">
      <div className="flex flex-wrap items-baseline gap-x-2 py-0.5">
        <span className={cx("font-semibold", color)}>{node.name}</span>
        <span className="text-[11.5px] text-faint">{node.length} B{node.encapsulated ? ", encapsulates" : ""}</span>
        {node.preview && <span className="min-w-0 break-all text-ink">{node.preview}</span>}
      </div>
      {node.children.length > 0 && (
        <ul className="m-0 list-none border-l border-line pl-4">
          {node.children.map((c, i) => <Tree key={i} node={c} />)}
        </ul>
      )}
    </li>
  );
}

function Asn1View({ der }: { der: Uint8Array }) {
  return (
    <Collapsible title={<>Raw ASN.1 structure <span className="font-normal text-muted">({plural(der.length, "byte")})</span></>}>
      {() => {
        let tree: TreeNode;
        try { tree = asn1Tree(der); } catch (e) { return <Status kind="err">{(e as Error).message}</Status>; }
        return <ul className="m-0 max-h-[560px] list-none overflow-auto p-0 font-mono text-[12.5px] leading-relaxed"><Tree node={tree} /></ul>;
      }}
    </Collapsible>
  );
}

function PublicKeyPanel({ b }: { b: Block }) {
  const { openTool } = useApp();
  const [open, setOpen] = useState(false);
  const pk = useMemo(() => publicKeyOf(b), [b]);
  if (!pk) return null;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => setOpen(!open)}><KeyRound />{open ? "Hide public key" : "Extract public key"}</Button>
        {pk.rsa && <Button size="sm" onClick={() => openTool("rsa-encrypt", pk.b64)}><LockKeyhole />Open in RSA encrypt</Button>}
      </div>
      {open && (
        <Cols>
          <ValueBlock label="Public key, PEM" value={pk.pem} filename="public_key.pem" />
          <ValueBlock label="Public key, one-line Base64" value={pk.b64} hint="X.509 SubjectPublicKeyInfo: what Java's X509EncodedKeySpec and RSA encrypt expect." />
        </Cols>
      )}
    </div>
  );
}

function BlockCard({ b, index, total, now, issuerOf }: { b: Block; index: number; total: number; now: number; issuerOf: string | null }) {
  const c = b.cert;
  const v = c ? validity(c.notBefore.getTime(), c.notAfter.getTime(), now) : null;
  const daysLeft = c ? Math.floor((c.notAfter.getTime() - now) / 86400000) : 0;
  const subtitle = c ? shortName(c.subject) : b.csr ? shortName(b.csr.subject) : b.key ? b.key.summary : b.label;
  return (
    <Pane
      title={<span className="flex flex-wrap items-baseline gap-x-2">{total > 1 && <span className="text-muted">#{index + 1}</span>}{KIND_LABEL[b.kind]}<span className="font-normal text-muted break-all">{subtitle}</span></span>}
      actions={<>
        {v && <ValidityBadge v={v} />}
        {c && v === "valid" && <Badge kind={daysLeft < 30 ? "warn" : "neutral"}>{plural(daysLeft, "day")} left</Badge>}
        {c?.selfSigned && <Badge>Self-signed</Badge>}
        {c?.basicConstraints?.ca && <Badge kind="brand">CA</Badge>}
        {b.format && <Badge>{b.format}</Badge>}
      </>}>
      {b.error && <Status kind="err">{b.label !== "DER" ? `${b.label} (line ${b.line}): ` : ""}{b.error}</Status>}
      {c && <CertDetails c={c} now={now} issuerOf={issuerOf} />}
      {b.csr && (
        <Cols>
          <KV rows={[["Subject", <Name key="s" attrs={b.csr.subject} />], ["Signature", b.csr.sigAlg], ...(b.csr.challenge ? [["Challenge password", "Present"] as [ReactNode, ReactNode]] : [])]} />
          <KV rows={[...keyRows(b.csr.key),
            ...(b.csr.san.length ? [["Requested names", <Chips key="san" items={b.csr.san} mono />] as [ReactNode, ReactNode]] : []),
            ...(b.csr.keyUsage ? [["Key usage", <Chips key="ku" items={b.csr.keyUsage} />] as [ReactNode, ReactNode]] : []),
            ...(b.csr.extKeyUsage ? [["Extended usage", <Chips key="eku" items={b.csr.extKeyUsage} />] as [ReactNode, ReactNode]] : []),
          ]} />
        </Cols>
      )}
      {(b.kind === "public-key" || b.kind === "private-key") && b.key && (
        <KV rows={[
          ["Algorithm", <b key="a">{b.key.type}</b>],
          ["Size", b.key.bits ? `${b.key.bits} bits` : "Unknown"],
          ...(b.key.curve ? [["Curve", b.key.curve] as [ReactNode, ReactNode]] : []),
          ...(b.key.exponent != null ? [["Exponent", b.key.exponent.toString()] as [ReactNode, ReactNode]] : []),
          ["Format", `${b.format ?? ""} (BEGIN ${b.label})`],
          ...(b.label === "RSA PUBLIC KEY" ? [["Java", "X509EncodedKeySpec needs BEGIN PUBLIC KEY: use Extract public key below."] as [ReactNode, ReactNode]] : []),
          ...(b.label === "RSA PRIVATE KEY" ? [["Java", "PKCS8EncodedKeySpec needs BEGIN PRIVATE KEY: convert with openssl pkcs8 -topk8 -nocrypt."] as [ReactNode, ReactNode]] : []),
        ]} />
      )}
      {b.kind === "private-key" && <PrivacyNote>Private keys are only read in this tab. History skips them unless you allow it in History settings.</PrivacyNote>}
      {b.encrypted && (
        <>
          <Status kind="warn">This private key is password-protected. Its contents cannot be read without the password.</Status>
          <KV rows={[["Encryption", b.encrypted.scheme], ...b.encrypted.details.map((d) => [d.split(": ")[0], d.split(": ").slice(1).join(": ")] as [ReactNode, ReactNode])]} />
        </>
      )}
      {b.crl && (
        <KV rows={[["Issuer", <Name key="i" attrs={b.crl.issuer} />], ["This update", <When key="t" d={b.crl.thisUpdate} now={now} />],
          ["Next update", b.crl.nextUpdate ? <When key="n" d={b.crl.nextUpdate} now={now} /> : "Not set"], ["Revoked", plural(b.crl.revoked, "certificate")], ["Signature", b.crl.sigAlg]]} />
      )}
      <PublicKeyPanel b={b} />
      {c && c.extensions.length > 0 && <Extensions list={c.extensions} />}
      {b.der.length > 0 && <Asn1View der={b.der} />}
    </Pane>
  );
}

function summary(blocks: Block[]): string {
  const counts = new Map<string, number>();
  for (const b of blocks) {
    const k = b.kind === "unknown" ? "other block" : KIND_LABEL[b.kind].replace(/ \(.*\)$/, "").toLowerCase();
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return [...counts].map(([k, n]) => plural(n, k)).join(", ");
}

function PemInspector({ input }: ToolProps) {
  const [text, setText] = useState(() => (input?.trim() ? input : SAMPLE_CERT));
  useRecord(text); // private keys are caught by content and skipped unless allowed
  const [fileNote, setFileNote] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const now = useMemo(() => Date.now(), []);
  const result = useMemo(() => inspect(text), [text]);
  const blocks = result.blocks;

  const certs = blocks.filter((b) => b.cert);
  const issuerOf = (b: Block): string | null => {
    if (!b.cert || b.cert.selfSigned) return null;
    const i = blocks.findIndex((x) => x !== b && x.cert && x.cert.subjectId === b.cert!.issuerId);
    return i >= 0 ? `Issued by #${i + 1} in this list.` : certs.length > 1 ? "The issuer is not in this list." : null;
  };

  const openFile = async (f: File) => {
    const buf = new Uint8Array(await f.arrayBuffer());
    const isDer = buf[0] === 0x30 && !/^-----/.test(new TextDecoder().decode(buf.subarray(0, 32)));
    setText(isDer ? bytesToB64(buf) : new TextDecoder().decode(buf));
    setFileNote(`Opened ${f.name}${isDer ? " (binary DER, shown as Base64)" : ""}.`);
  };

  const bad = blocks.filter((b) => b.error).length;
  return (
    <Stack>
      <Pane title="Input">
        <Field label="PEM blocks or Base64 DER" htmlFor="pem-input"
          action={<span className="flex items-center gap-1">
            <LinkButton onClick={() => fileRef.current?.click()}><FolderOpen className="mr-1 inline size-3.5" />Open file</LinkButton>
            {text !== SAMPLE_CERT && <LinkButton onClick={() => { setText(SAMPLE_CERT); setFileNote(null); }}>Load sample</LinkButton>}
            <LinkButton onClick={() => { setText(""); setFileNote(null); }}>Clear</LinkButton>
          </span>}>
          <CodeArea id="pem-input" size="sm" rows={7} value={text} onChange={(e) => { setText(e.target.value); setFileNote(null); }}
            placeholder={"-----BEGIN CERTIFICATE-----\nMIIDdzCCAl+gAwIBAgIE…\n-----END CERTIFICATE-----\n\nCertificate chains, public keys, private keys and CSRs all work."} />
        </Field>
        <input ref={fileRef} type="file" className="hidden" accept=".pem,.crt,.cer,.der,.key,.csr,.pub,.txt" aria-label="Open a certificate or key file"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void openFile(f); e.target.value = ""; }} />
        {!text.trim() ? <Status>Paste a certificate, a chain, a key or a CSR. Several PEM blocks are read one by one.</Status>
          : result.error ? <Status kind="err">{result.error}</Status>
          : <Status kind={bad ? "warn" : "ok"}>Found {summary(blocks)}{bad ? `; ${plural(bad, "block")} could not be read fully` : ""}.</Status>}
        {fileNote && <Status>{fileNote}</Status>}
        {text === SAMPLE_CERT && <Status>A sample self-signed certificate is loaded. Paste your own to replace it.</Status>}
      </Pane>
      {blocks.map((b, i) => <BlockCard key={i + b.label + b.der.length} b={b} index={i} total={blocks.length} now={now} issuerOf={issuerOf(b)} />)}
    </Stack>
  );
}

export const pemInspector: ToolDef = {
  id: "pem-inspector",
  cat: "security",
  name: "PEM & cert inspector",
  desc: "Read certificates, chains, CSRs and keys: names, dates, SANs, fingerprints.",
  keywords: "pem der x509 certificate cert ssl tls chain csr public private key fingerprint san expiry asn1 openssl",
  icon: FileBadge,
  sample: { label: "Certificate", text: SAMPLE_CERT },
  detect(text) {
    const t = text.trim();
    if (!t.includes("-----BEGIN ")) {
      if (t.length < 300 || t.length > 20000 || !/^MII[A-Za-z0-9+/=\s]+$/.test(t)) return null;
      try { const c = parseCertificate(b64ToBytes(t)); return { score: 0.9, note: `X.509 certificate (Base64 DER) for ${shortName(c.subject)}` }; } catch { return null; }
    }
    const c = firstCertificate(t);
    if (c) {
      const n = t.match(/-----BEGIN CERTIFICATE-----/g)!.length;
      const now = Date.now();
      const when = c.notAfter.getTime() < now ? `expired ${relative(c.notAfter.getTime(), now)}` : `expires ${relative(c.notAfter.getTime(), now)}`;
      return { score: 0.95, note: n > 1 ? `Certificate chain of ${n}, first for ${shortName(c.subject)}` : `X.509 certificate for ${shortName(c.subject)}, ${when}` };
    }
    const m = /-----BEGIN ([A-Z0-9 ]+)-----/.exec(t);
    return m ? { score: 0.6, note: `PEM block: ${m[1].toLowerCase()}` } : null;
  },
  component: PemInspector,
};
