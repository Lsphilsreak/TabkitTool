/** KHQR builder: form -> KHQR string, live QR, payment card preview, PNG downloads. */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ChevronRight, Download, QrCode, RefreshCw, ScanQrCode } from "lucide-react";
import type { ToolDef, ToolProps } from "../../core/types";
import { useRecord } from "../../lib/history";
import { useApp } from "../../core/app";
import { Button, CodeArea, Cols, CopyButton, Field, Figs, Note, Pane, Segmented, Stack, Status, TextInput, cx } from "../../components/ui";
import { download, toast } from "../../lib/browser";
import { store } from "../../lib/store";
import {
  LIMITS, buildKhqr, cleanInput, formatAmount, inputFromSummary, isoMinute, looksLikeKhqr, normalizeAmount, parseKhqr, summarize,
  type BuildIssue, type KhqrInput,
} from "./khqr";
import { CARD_H, CARD_W, canvasToBlob, dataUrlToBlob, drawCard, loadCardFonts } from "./qr";
import { useNow, useQr } from "./parts";

type Form = Required<Omit<KhqrInput, "createdMs" | "expiresMs">> & { expiryMin: string };

const DEFAULT: Form = {
  type: "individual", accountId: "john_smith@devb", accountInfo: "", merchantId: "", bank: "Dev Bank",
  merchantName: "John Smith", merchantCity: "Phnom Penh", currency: "USD", amount: "1.50", mcc: "5999",
  billNumber: "", mobileNumber: "", storeLabel: "", terminalLabel: "", purpose: "",
  altLanguage: "km", altName: "", altCity: "", expiryMin: "15",
};
const STORE_KEY = "khqr-builder";

function initialForm(input: string | null): Form {
  if (input && looksLikeKhqr(cleanInput(input))) {
    const p = parseKhqr(cleanInput(input));
    if (!p.error) {
      const s = summarize(p.fields);
      const i = inputFromSummary(s);
      const mins = s.createdMs && s.expiresMs ? String(Math.max(1, Math.round((s.expiresMs - s.createdMs) / 60000))) : DEFAULT.expiryMin;
      return { ...DEFAULT, ...Object.fromEntries(Object.entries(i).map(([k, v]) => [k, v ?? ""])), altLanguage: i.altLanguage || "km", expiryMin: mins } as Form;
    }
  }
  return { ...DEFAULT, ...store.get<Partial<Form>>(STORE_KEY, {}) };
}

/* ---------- form bits ---------- */

function Counter({ n, max }: { n: number; max: number }) {
  return <span className={cx("text-[12px] tabular-nums", n > max ? "font-semibold text-amber-700 dark:text-amber-400" : "text-faint")}>{n}/{max}</span>;
}

function Input({ id, label, value, onChange, max, issue, hint, placeholder, mono, inputMode, suffix }: {
  id: string; label: string; value: string; onChange: (v: string) => void; max?: number; issue?: BuildIssue; hint?: ReactNode;
  placeholder?: string; mono?: boolean; inputMode?: "decimal" | "numeric" | "tel"; suffix?: string;
}) {
  return (
    <Field label={label} htmlFor={id} action={max ? <Counter n={value.trim().length} max={max} /> : undefined} hint={!issue ? hint : undefined}>
      <div className="relative">
        <TextInput id={id} mono={mono} value={value} inputMode={inputMode} placeholder={placeholder} onChange={(e) => onChange(e.target.value)}
          aria-invalid={issue?.level === "err" || undefined} className={cx(suffix && "pr-14", issue?.level === "err" && "border-red-400 dark:border-red-500/60")} />
        {suffix && <span className="pointer-events-none absolute inset-y-0 right-3.5 grid place-items-center text-[13px] font-semibold text-muted">{suffix}</span>}
      </div>
      {issue && <Status kind={issue.level}>{issue.msg}</Status>}
    </Field>
  );
}

function Section({ title, summary, open, children }: { title: string; summary?: string; open?: boolean; children: ReactNode }) {
  return (
    <details open={open} className="group rounded-xl border border-line [&[open]>summary]:border-b">
      <summary className="flex cursor-pointer list-none items-center gap-2 border-line px-3.5 py-2.5 text-[14px] font-semibold select-none hover:bg-sunk [&::-webkit-details-marker]:hidden">
        <ChevronRight className="size-4 text-muted transition group-open:rotate-90" />
        {title}
        {summary && <span className="ml-auto truncate text-[12.5px] font-normal text-muted">{summary}</span>}
      </summary>
      <div className="grid gap-4 p-3.5 sm:grid-cols-2">{children}</div>
    </details>
  );
}

function ExpiryNote({ expiresMs }: { expiresMs: number }) {
  const now = useNow(1000);
  const left = Math.max(0, expiresMs - now);
  const mm = Math.floor(left / 60000), ss = Math.floor((left % 60000) / 1000);
  const at = new Date(expiresMs).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return <>{left > 0 ? <>Expires at {at}, <span className="tabular-nums">{mm}:{String(ss).padStart(2, "0")}</span> left</> : `Expired at ${at}`}</>;
}

/* ---------- tool ---------- */

function KhqrBuilder({ input }: ToolProps) {
  const { openTool } = useApp();
  const [form, setForm] = useState<Form>(() => initialForm(input));
  const [stamp, setStamp] = useState(() => Date.now());
  const [cardUrl, setCardUrl] = useState("");

  const set = <K extends keyof Form>(k: K, v: Form[K]) => {
    setForm((f) => { const n = { ...f, [k]: v }; store.set(STORE_KEY, n); return n; });
    setStamp(Date.now());
  };

  const amount = normalizeAmount(form.amount);
  const dynamic = amount !== "";
  const mins = form.expiryMin.trim();
  const minsBad = dynamic && mins !== "" && !(/^\d+$/.test(mins) && Number(mins) > 0 && Number(mins) <= 525600);
  const expiresMs = dynamic && mins && !minsBad ? stamp + Number(mins) * 60000 : undefined;

  const built = useMemo(() => buildKhqr({
    ...form,
    createdMs: expiresMs ? stamp : undefined,
    expiresMs,
  }), [form, stamp, expiresMs]);
  const text = minsBad ? null : built.text;
  const issue = (k: BuildIssue["field"]) => built.issues.find((i) => i.field === k);
  const warnings = built.issues.filter((i) => i.level === "warn");
  const errors = built.issues.filter((i) => i.level === "err");
  // Save the built KHQR once the form differs from its starting values; reopening it refills the form.
  const [startForm] = useState(() => JSON.stringify(form));
  useRecord(text ?? "", { skip: errors.length > 0 || (input == null && JSON.stringify(form) === startForm) });
  const qr = useQr(text ?? "", 900);

  const amountLabel = dynamic && !issue("amount") ? formatAmount(amount, form.currency) : "";
  useEffect(() => {
    if (!text) { setCardUrl(""); return; }
    let live = true;
    const t = setTimeout(() => {
      void loadCardFonts().then(() => {
        if (!live) return;
        try { setCardUrl(drawCard({ text, name: form.merchantName.trim(), amount: amountLabel, currency: form.currency }, 2).toDataURL("image/png")); }
        catch { setCardUrl(""); }
      });
    }, 120);
    return () => { live = false; clearTimeout(t); };
  }, [text, form.merchantName, form.currency, amountLabel]);

  const slug = (form.merchantName.trim() || "khqr").replace(/[^\w-]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "khqr";
  const downloadCard = async () => {
    if (!text) return;
    await loadCardFonts();
    download(`khqr-card-${slug}.png`, await canvasToBlob(drawCard({ text, name: form.merchantName.trim(), amount: amountLabel, currency: form.currency }, 4)));
  };

  const optCount = (keys: (keyof Form)[]) => keys.filter((k) => String(form[k]).trim()).length;
  const addKeys: (keyof Form)[] = ["billNumber", "mobileNumber", "storeLabel", "terminalLabel", "purpose"];
  const langKeys: (keyof Form)[] = ["altName", "altCity"];

  return (
    <Cols>
      <Stack>
        <Pane title="Account">
          <Segmented value={form.type} onChange={(v) => set("type", v)}
            options={[{ value: "individual", label: "Individual (tag 29)" }, { value: "merchant", label: "Merchant (tag 30)" }]} />
          <Input id="kb-acc" label="Bakong account ID" mono value={form.accountId} onChange={(v) => set("accountId", v)} max={LIMITS.accountId}
            issue={issue("accountId")} placeholder="john_smith@devb" hint="The name@bank ID registered in Bakong." />
          <div className="grid gap-4 sm:grid-cols-2">
            {form.type === "merchant"
              ? <Input id="kb-mid" label="Merchant ID" mono value={form.merchantId} onChange={(v) => set("merchantId", v)} max={LIMITS.merchantId} issue={issue("merchantId")} placeholder="123456" />
              : <Input id="kb-info" label="Account information (optional)" mono value={form.accountInfo} onChange={(v) => set("accountInfo", v)} max={LIMITS.accountInfo} issue={issue("accountInfo")} placeholder="Account number" />}
            <Input id="kb-bank" label={form.type === "merchant" ? "Acquiring bank" : "Acquiring bank (optional)"} value={form.bank} onChange={(v) => set("bank", v)} max={LIMITS.bank} issue={issue("bank")} placeholder="Dev Bank" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input id="kb-name" label="Merchant name" value={form.merchantName} onChange={(v) => set("merchantName", v)} max={LIMITS.merchantName} issue={issue("merchantName")} />
            <Input id="kb-city" label="City" value={form.merchantCity} onChange={(v) => set("merchantCity", v)} max={LIMITS.merchantCity} issue={issue("merchantCity")} />
          </div>
        </Pane>

        <Pane title="Payment">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Currency"><Segmented value={form.currency} onChange={(v) => set("currency", v)} options={[{ value: "USD", label: "USD (840)" }, { value: "KHR", label: "KHR (116)" }]} /></Field>
            <Input id="kb-mcc" label="Merchant category code" mono inputMode="numeric" value={form.mcc} onChange={(v) => set("mcc", v)} issue={issue("mcc")} placeholder="5999" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input id="kb-amount" label="Amount (optional)" mono inputMode="decimal" value={form.amount} onChange={(v) => set("amount", v)} suffix={form.currency}
              issue={issue("amount")} placeholder="Empty for a static QR"
              hint={dynamic ? `Dynamic QR (12). ${form.currency === "KHR" ? "Whole riel, no decimals." : "Up to 2 decimals."}` : "Empty: static QR (11), the payer types the amount."} />
            {dynamic
              ? <Input id="kb-exp" label="Expires in (minutes)" mono inputMode="numeric" value={form.expiryMin} onChange={(v) => set("expiryMin", v)}
                  issue={minsBad ? { field: "expiresMs", level: "err", msg: "Enter whole minutes, 1 to 525600." } : undefined}
                  hint={expiresMs ? <ExpiryNote expiresMs={expiresMs} /> : "Empty: no timestamp field (99)."} />
              : <Note>A static QR has no amount and no expiry. Add an amount to make it dynamic.</Note>}
          </div>
        </Pane>

        <Pane title="Optional fields">
          <Section title="Additional data (62)" summary={optCount(addKeys) ? `${optCount(addKeys)} set` : "Bill number, mobile, labels"} open={optCount(addKeys) > 0}>
            <Input id="kb-bill" label="Bill number" mono value={form.billNumber} onChange={(v) => set("billNumber", v)} max={LIMITS.billNumber} issue={issue("billNumber")} placeholder="INV-0001" />
            <Input id="kb-mobile" label="Mobile number" mono inputMode="tel" value={form.mobileNumber} onChange={(v) => set("mobileNumber", v)} max={LIMITS.mobileNumber} issue={issue("mobileNumber")} placeholder="85512345678" />
            <Input id="kb-store" label="Store label" value={form.storeLabel} onChange={(v) => set("storeLabel", v)} max={LIMITS.storeLabel} issue={issue("storeLabel")} />
            <Input id="kb-term" label="Terminal label" value={form.terminalLabel} onChange={(v) => set("terminalLabel", v)} max={LIMITS.terminalLabel} issue={issue("terminalLabel")} />
            <Input id="kb-purpose" label="Purpose of transaction" value={form.purpose} onChange={(v) => set("purpose", v)} max={LIMITS.purpose} issue={issue("purpose")} />
          </Section>
          <Section title="Alternate language (64)" summary={optCount(langKeys) ? `${form.altLanguage || "?"}: ${[form.altName, form.altCity].filter((x) => x.trim()).join(", ")}` : "Name and city in Khmer"} open={optCount(langKeys) > 0}>
            <Input id="kb-lang" label="Language code" mono value={form.altLanguage} onChange={(v) => set("altLanguage", v)} issue={issue("altLanguage")} placeholder="km" />
            <div className="hidden sm:block" />
            <Input id="kb-altname" label="Merchant name" value={form.altName} onChange={(v) => set("altName", v)} max={LIMITS.altName} issue={issue("altName")} placeholder="ចន ស្មីត" />
            <Input id="kb-altcity" label="City" value={form.altCity} onChange={(v) => set("altCity", v)} max={LIMITS.altCity} issue={issue("altCity")} placeholder="ភ្នំពេញ" />
          </Section>
          <Button variant="ghost" className="self-start" onClick={() => { setForm(DEFAULT); store.remove(STORE_KEY); setStamp(Date.now()); }}>Reset to example</Button>
        </Pane>
      </Stack>

      <Stack>
        <Pane title="KHQR card" actions={<>
          <Button disabled={!text} onClick={() => void downloadCard()}><Download />Card PNG</Button>
          <Button disabled={!qr.url} onClick={() => download(`khqr-${slug}.png`, dataUrlToBlob(qr.url))}><Download />QR PNG</Button>
        </>}>
          <div className="grid place-items-center rounded-xl bg-sunk px-4 py-6">
            {cardUrl ? <img src={cardUrl} width={CARD_W} height={CARD_H} alt={`KHQR card for ${form.merchantName}`} className="h-auto max-w-full rounded-[18px] shadow-xl shadow-slate-900/15 ring-1 ring-black/5 dark:shadow-black/50" />
              : <div className="grid place-items-center rounded-[18px] border-2 border-dashed border-line-strong px-6 text-center text-[13.5px] text-muted" style={{ width: CARD_W, maxWidth: "100%", height: CARD_H }}>
                  {errors.length || minsBad ? "Fix the highlighted fields to see the card." : "Drawing…"}
                </div>}
          </div>
          <Note>A preview in the style of a KHQR payment card, without official logos. Scan it with a banking app to test.</Note>
        </Pane>

        <Pane title="KHQR string" actions={<>
          <Button disabled={!text} onClick={() => text && openTool("khqr-decoder", text)}><ScanQrCode />Open in decoder</Button>
          <CopyButton text={text ?? ""} />
        </>}>
          <CodeArea readOnly size="sm" rows={4} value={text ?? ""} aria-label="KHQR string" placeholder="The KHQR string appears here." />
          {errors.length > 0 || minsBad ? <Status kind="err">{minsBad ? "Expiry minutes are not valid." : errors.length === 1 ? errors[0].msg : `${errors.length} fields need fixing.`}</Status>
            : warnings.length ? warnings.map((w, i) => <Status key={i} kind="warn">{w.msg}</Status>)
            : <Status kind="ok">Valid KHQR, CRC {text?.slice(-4)}.</Status>}
          <Figs items={[
            { label: "Type", value: dynamic ? "Dynamic" : "Static" },
            { label: "Amount", value: dynamic && amountLabel ? `${amountLabel} ${form.currency}` : "Any" },
            { label: "Length", value: text ? `${text.length} chars` : "–" },
            { label: "CRC", value: text ? text.slice(-4) : "–" },
          ]} />
          {expiresMs && text && (
            <Row2>
              <span className="text-[13.5px] text-muted">Creation and expiry times (tag 99) are taken at your last edit. <ExpiryNote expiresMs={expiresMs} /> ({isoMinute(expiresMs)}).</span>
              <Button size="sm" onClick={() => { setStamp(Date.now()); toast("Timestamps refreshed"); }}><RefreshCw />Refresh</Button>
            </Row2>
          )}
        </Pane>
      </Stack>
    </Cols>
  );
}

function Row2({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center justify-between gap-2">{children}</div>;
}

export const khqrBuilder: ToolDef = {
  id: "khqr-builder",
  cat: "khqr",
  name: "KHQR builder",
  desc: "Create a test KHQR string, QR code and payment card for any Bakong account.",
  keywords: "khqr bakong nbc emv qr payment generate create build merchant individual static dynamic card cambodia",
  icon: QrCode,
  component: KhqrBuilder,
};
