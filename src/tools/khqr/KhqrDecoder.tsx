/** KHQR decoder: every TLV field, a summary, CRC check/fix, QR render and scan from image. */
import { Fragment, useMemo, useState, type ClipboardEvent, type ReactNode } from "react";
import { Download, PencilLine, ScanQrCode, Wrench } from "lucide-react";
import { md5 } from "@noble/hashes/legacy.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import type { ToolDef, ToolProps } from "../../core/types";
import { useRecord } from "../../lib/history";
import { useApp } from "../../core/app";
import { Badge, Button, CodeArea, Cols, Dropzone, Field, LinkButton, Note, Pane, Stack, Status, cx } from "../../components/ui";
import { download, toast } from "../../lib/browser";
import { utf8Encode } from "../../lib/bytes";
import {
  SAMPLE_KHQR, checkCrc, cleanInput, formatAmount, isoMinute, looksLikeKhqr, meaning, parseKhqr, relTime, summarize, validate, type Field as TlvField,
} from "./khqr";
import { dataUrlToBlob, scanQrImage } from "./qr";
import { IconCopy, QrTile, useNow, useQr } from "./parts";

/* ---------- colourised string ---------- */

const TAG = "text-indigo-600 dark:text-indigo-400 font-semibold";
const LEN = "text-amber-600 dark:text-amber-400";

function Pieces({ fields, depth = 0 }: { fields: TlvField[]; depth?: number }) {
  return (
    <>
      {fields.map((f, i) => (
        <Fragment key={i}>
          <span className={cx(TAG, depth > 0 && "opacity-75")}>{f.id}</span>
          <span className={cx(LEN, depth > 0 && "opacity-75")}>{String(f.length).padStart(2, "0")}</span>
          {f.children ? <span className="rounded bg-indigo-500/[.07]"><Pieces fields={f.children} depth={depth + 1} /></span>
            : <span className={f.id === "63" && depth === 0 ? "text-emerald-700 dark:text-emerald-400" : "text-ink"}>{f.value}</span>}
        </Fragment>
      ))}
    </>
  );
}

/* ---------- field table ---------- */

function KnownBadge({ f }: { f: TlvField }) {
  if (f.known === "unknown") return <Badge kind="warn">Unknown</Badge>;
  if (f.known === "emv") return <Badge>EMV</Badge>;
  return null;
}

function Value({ f, m, short }: { f: TlvField; m: string | null; short?: boolean }) {
  return (
    <>
      {f.children ? <span className="text-[12.5px] text-muted">{f.children.length} nested field{f.children.length === 1 ? "" : "s"}{short ? `, length ${f.length}` : ""}</span>
        : <span className="font-mono text-[12.5px] break-all">{f.value || <i className="font-sans text-faint">empty</i>}{short && <span className="font-sans text-faint"> · {f.length}</span>}</span>}
      {m && <span className="mt-0.5 block text-[12.5px] text-muted">{m}</span>}
      {f.nestedError && <span className="mt-1 block text-[12.5px] font-medium text-red-600 dark:text-red-400">{f.nestedError}</span>}
    </>
  );
}

function FieldRows({ fields, parent }: { fields: TlvField[]; parent?: string }) {
  return (
    <>
      {fields.map((f, i) => {
        const m = meaning(f, parent);
        return (
          <Fragment key={(parent ?? "") + i}>
            <tr className={cx("border-b border-line last:border-0", parent ? "bg-sunk/50" : "")}>
              <td className={cx("whitespace-nowrap py-2.5 pr-3 align-top font-mono text-[12.5px]", parent ? "pl-5 sm:pl-9" : "pl-3.5")}>
                {parent ? <span className="text-faint">{parent}.</span> : null}<b className="font-semibold text-indigo-600 dark:text-indigo-400">{f.id}</b>
              </td>
              <td className="py-2.5 pr-3.5 align-top sm:pr-3">
                <span className="inline-flex flex-wrap items-center gap-1.5"><span className={cx(parent ? "text-ink" : "font-semibold")}>{f.name}</span><KnownBadge f={f} /></span>
                <span className="block sm:hidden"><Value f={f} m={m} short /></span>
              </td>
              <td className="hidden whitespace-nowrap py-2.5 pr-3 text-right align-top font-mono text-[12.5px] tabular-nums text-muted sm:table-cell">{f.length}</td>
              <td className="hidden py-2.5 pr-3.5 align-top sm:table-cell"><Value f={f} m={m} /></td>
            </tr>
            {f.children && <FieldRows fields={f.children} parent={f.id} />}
          </Fragment>
        );
      })}
    </>
  );
}

/* ---------- summary ---------- */

function Row({ k, v, mono, copy }: { k: string; v: ReactNode; mono?: boolean; copy?: string }) {
  return (
    <tr className="border-b border-line last:border-0 even:bg-sunk/60">
      <th className="w-px whitespace-nowrap px-3.5 pb-2 pt-[13px] text-left align-top text-[13px] font-semibold text-muted">{k}</th>
      <td className={cx("px-3.5 py-2 align-top break-all text-[13.5px]", mono && "font-mono text-[12.5px]")}>
        <span className="flex min-h-7 items-start justify-between gap-2"><span className="min-w-0 pt-[5px]">{v}</span>{copy && <IconCopy text={copy} label={`Copy ${k.toLowerCase()}`} />}</span>
      </td>
    </tr>
  );
}

/* ---------- tool ---------- */

function KhqrDecoder({ input }: ToolProps) {
  const { openTool } = useApp();
  const [text, setText] = useState(() => (input && input.trim() ? cleanInput(input) : SAMPLE_KHQR));
  useRecord(text);
  const [scan, setScan] = useState<{ kind: "ok" | "err" | "info"; msg: string } | null>(null);
  const now = useNow(15_000);

  const s = useMemo(() => cleanInput(text), [text]);
  const parsed = useMemo(() => (s ? parseKhqr(s) : null), [s]);
  const crc = useMemo(() => (s ? checkCrc(s) : null), [s]);
  const fields = parsed?.fields ?? [];
  const sum = useMemo(() => summarize(fields), [fields]);
  const issues = useMemo(() => (parsed && !parsed.error ? validate(parsed.fields, now) : []), [parsed, now]);
  const hash = useMemo(() => (s ? bytesToHex(md5(utf8Encode(s))) : ""), [s]);
  const qr = useQr(s);

  const fix = () => {
    const c = checkCrc(s);
    const next = c.present ? s.slice(0, -4) + c.expected : (s.endsWith("6304") ? s : s + "6304") + c.expected;
    setText(next);
    toast(c.present ? `CRC set to ${c.expected}` : "CRC field added");
  };

  const onImage = async (f: Blob) => {
    setScan({ kind: "info", msg: "Reading the image…" });
    try {
      const r = await scanQrImage(f);
      if (r == null) setScan({ kind: "err", msg: "No QR code found in this image. Try a sharper, closer or uncropped picture." });
      else { setText(r); setScan({ kind: "ok", msg: looksLikeKhqr(r) ? "QR code read and loaded." : "QR code read, but it does not look like KHQR (it should start with 000201)." }); }
    } catch (e) { setScan({ kind: "err", msg: (e as Error).message }); }
  };

  const onPaste = (e: ClipboardEvent) => {
    const file = [...e.clipboardData.files].find((f) => f.type.startsWith("image/"));
    if (file) { e.preventDefault(); void onImage(file); }
  };

  const expired = sum.expiresMs != null && sum.expiresMs < now;
  const consumed = fields.reduce((n, f) => n + 4 + f.value.length, 0);
  const crcOk = crc?.ok ?? false;
  const name = sum.merchantName || "Unnamed merchant";

  return (
    <Stack>
      <Cols>
        <Pane title="KHQR string" actions={
          <Button disabled={!qr.url} onClick={() => download(`khqr-${(sum.merchantName || "qr").replace(/[^\w-]+/g, "-").toLowerCase()}.png`, dataUrlToBlob(qr.url))}><Download />QR PNG</Button>}>
          <Field label="KHQR or EMV QR string" htmlFor="khqr-in"
            action={<span className="flex gap-1"><LinkButton onClick={() => { setText(SAMPLE_KHQR); setScan(null); }}>Example</LinkButton><LinkButton onClick={() => { setText(""); setScan(null); }}>Clear</LinkButton></span>}>
            <CodeArea id="khqr-in" size="sm" rows={5} value={text} onChange={(e) => setText(e.target.value)} onPaste={onPaste}
              placeholder="Paste a KHQR string (000201010212…), or paste a screenshot of a QR code" />
          </Field>
          {!s ? <Status>Paste a KHQR string, or read one from an image below.</Status> : (
            <div className="flex flex-col gap-2">
              {parsed?.error && <Status kind="err">{parsed.error}</Status>}
              {crc && (crc.ok
                ? <Status kind="ok">CRC valid ({crc.found}).{crc.charCodeVariant && " It matches only when computed per character, not over UTF-8 bytes; some apps may reject it."}</Status>
                : (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50/60 px-3 py-2 dark:border-red-500/25 dark:bg-red-500/[.06]">
                    <Status kind="err">{crc.present ? <>CRC invalid: expected <b className="font-mono">{crc.expected}</b>, found <b className="font-mono">{crc.found}</b>.</> : "No CRC field (6304…) at the end."}</Status>
                    <Button size="sm" onClick={fix}><Wrench />{crc.present ? "Fix CRC" : "Add CRC"}</Button>
                  </div>
                ))}
              {parsed?.unit === "bytes" && <Status kind="warn">Lengths in this string count UTF-8 bytes. The KHQR SDK counts characters, so other readers may fail on it.</Status>}
              {issues.map((i, k) => <Status key={k} kind={i.level}>{i.msg}</Status>)}
              {!parsed?.error && crcOk && issues.length === 0 && <Status kind="ok">All fields look right.</Status>}
            </div>
          )}
          <div className="flex flex-wrap items-stretch gap-4">
            <QrTile url={qr.url} error={s ? qr.error : null} alt={`QR code for ${name}`} size={168} />
            <div className="min-w-0 flex-1 basis-56 [&>label]:h-full">
              <Dropzone accept="image/*" onFile={onImage}>
                <span className="flex flex-col gap-0.5">
                  <b className="text-ink">Scan from image</b>
                  <span>Drop a screenshot or photo of a QR code, or click to choose. You can also paste an image into the box above.</span>
                </span>
              </Dropzone>
            </div>
          </div>
          {scan && <Status kind={scan.kind}>{scan.msg}</Status>}
        </Pane>

        <Pane title="Summary" actions={<>
          <Button onClick={() => openTool("khqr-builder", s)} disabled={!fields.length}><PencilLine />Edit in builder</Button>
        </>}>
          <div className="rounded-xl border border-line bg-sunk px-4 py-3.5">
            <div className="flex min-w-0 flex-col gap-1.5">
              <span className="text-[13px] font-medium text-muted">{sum.accountType === "merchant" ? "Merchant account" : sum.accountType === "individual" ? "Individual account" : "Account"}</span>
              <b className="text-xl font-bold tracking-tight break-words">{name}</b>
              <span className="text-[28px] font-extrabold leading-tight tracking-tight tabular-nums">
                {sum.amount ? <>{formatAmount(sum.amount, sum.currency)} <span className="text-base font-semibold text-muted">{sum.currency}</span></>
                  : <span className="text-lg font-semibold text-muted">Any amount{sum.currency ? `, ${sum.currency}` : ""}</span>}
              </span>
              <span className="flex flex-wrap gap-1.5">
                {sum.dynamic != null && <Badge kind="brand">{sum.dynamic ? "Dynamic" : "Static"}</Badge>}
                {crc && <Badge kind={crcOk ? "ok" : "err"}>{crcOk ? "CRC valid" : "CRC invalid"}</Badge>}
                {expired && <Badge kind="err">Expired</Badge>}
                {parsed?.error && <Badge kind="err">Broken TLV</Badge>}
              </span>
            </div>
          </div>
          {fields.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-line">
              <table className="w-full border-collapse"><tbody>
                <Row k="Bakong account" v={sum.accountId || "–"} mono copy={sum.accountId} />
                {sum.merchantId && <Row k="Merchant ID" v={sum.merchantId} mono copy={sum.merchantId} />}
                {sum.accountInfo && <Row k="Account info" v={sum.accountInfo} mono copy={sum.accountInfo} />}
                {sum.bank && <Row k="Acquiring bank" v={sum.bank} />}
                <Row k="City" v={sum.merchantCity || "–"} />
                {(sum.altName || sum.altCity) && <Row k={`Name (${sum.altLanguage || "alt"})`} v={[sum.altName, sum.altCity].filter(Boolean).join(", ")} />}
                {sum.billNumber && <Row k="Bill number" v={sum.billNumber} mono copy={sum.billNumber} />}
                {sum.mobileNumber && <Row k="Mobile number" v={sum.mobileNumber} mono />}
                {sum.storeLabel && <Row k="Store label" v={sum.storeLabel} />}
                {sum.terminalLabel && <Row k="Terminal label" v={sum.terminalLabel} />}
                {sum.purpose && <Row k="Purpose" v={sum.purpose} />}
                {sum.createdMs != null && <Row k="Created" v={<>{isoMinute(sum.createdMs)} <span className="text-muted">({relTime(sum.createdMs, now)})</span></>} />}
                {sum.expiresMs != null && <Row k="Expires" v={<span className="inline-flex flex-wrap items-center gap-1.5">{isoMinute(sum.expiresMs)} <span className="text-muted">({relTime(sum.expiresMs, now)})</span>{expired && <Badge kind="err">Expired</Badge>}</span>} />}
                <Row k="MD5" v={hash} mono copy={hash} />
              </tbody></table>
            </div>
          )}
          <Note>The MD5 is what the Bakong API's <code>check_transaction_by_md5</code> expects for this exact string.</Note>
        </Pane>
      </Cols>

      {(fields.length > 0 || parsed?.error) && (
        <Pane title="Fields" actions={<span className="text-[13px] text-muted">{fields.length} top-level field{fields.length === 1 ? "" : "s"}, {s.length} characters</span>}>
          <div className="rounded-xl border border-line bg-sunk px-3.5 py-3 font-mono text-[13px] leading-relaxed break-all" aria-label="String split into fields">
            <Pieces fields={fields} />
            {parsed?.unit === "chars" && consumed < s.length && <span className="rounded bg-red-500/15 text-red-700 underline decoration-wavy dark:text-red-300">{s.slice(consumed)}</span>}
          </div>
          <p className="m-0 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-muted">
            <span><span className={TAG}>00</span> field ID</span><span><span className={LEN}>02</span> length</span><span>value</span>
            <span><span className="rounded bg-indigo-500/[.07] px-1">tinted</span> nested fields</span>
          </p>
          <div className="overflow-x-auto rounded-xl border border-line">
            <table className="w-full border-collapse text-[13.5px]">
              <thead>
                <tr className="border-b border-line bg-sunk text-left text-[12px] font-semibold uppercase tracking-wide text-muted">
                  <th className="w-16 py-2 pl-3.5 pr-3 font-semibold sm:w-24">ID</th><th className="py-2 pr-3 font-semibold sm:w-[32%]">Name</th>
                  <th className="hidden w-14 py-2 pr-3 text-right font-semibold sm:table-cell">Len</th><th className="hidden py-2 pr-3.5 font-semibold sm:table-cell">Value</th>
                </tr>
              </thead>
              <tbody><FieldRows fields={fields} /></tbody>
            </table>
          </div>
        </Pane>
      )}
    </Stack>
  );
}

export const khqrDecoder: ToolDef = {
  id: "khqr-decoder",
  cat: "khqr",
  name: "KHQR decoder",
  desc: "Read a KHQR string or QR image: every field, amount, expiry and CRC check.",
  keywords: "khqr bakong nbc emv qr payment decode parse crc tlv cambodia scan merchant aba acleda",
  icon: ScanQrCode,
  sample: { label: "KHQR string", text: SAMPLE_KHQR },
  detect(text) {
    const t = cleanInput(text);
    if (!looksLikeKhqr(t)) return null;
    const p = parseKhqr(t);
    if (p.error) return null;
    const s = summarize(p.fields);
    const what = [s.merchantName || s.accountId || "unnamed", s.amount ? `${formatAmount(s.amount, s.currency)} ${s.currency}` : s.currency ? `any amount ${s.currency}` : ""].filter(Boolean).join(", ");
    return checkCrc(t).ok ? { score: 0.95, note: `KHQR for ${what}` } : { score: 0.8, note: `KHQR for ${what}, CRC invalid` };
  },
  component: KhqrDecoder,
};
