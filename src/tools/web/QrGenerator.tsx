import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { ArrowLeftRight, Contact, Download, Link, Mail, MessageSquare, Phone, QrCode, Type, Wifi } from "lucide-react";
import type { ToolDef, ToolProps } from "../../core/types";
import { useRecord } from "../../lib/history";
import { Button, Checkbox, CodeArea, CopyButton, Field, Figs, Note, Output, Pane, Row, Segmented, Select, Stack, Status, TextInput, cx } from "../../components/ui";
import { download } from "../../lib/browser";
import { useStored } from "../../lib/store";
import { contrast, parseColor } from "./color";
import {
  emailPayload, payloadWarnings, phonePayload, smsPayload, urlPayload, vcardPayload, wifiPayload,
  type ContactInfo, type EmailInfo, type QrKind, type SmsInfo, type WifiInfo,
} from "./qrpayload";

const KINDS: { value: QrKind; label: string; icon: typeof Link }[] = [
  { value: "url", label: "Link", icon: Link },
  { value: "text", label: "Text", icon: Type },
  { value: "wifi", label: "Wi-Fi", icon: Wifi },
  { value: "contact", label: "Contact", icon: Contact },
  { value: "email", label: "Email", icon: Mail },
  { value: "sms", label: "SMS", icon: MessageSquare },
  { value: "phone", label: "Call", icon: Phone },
];

type Level = "L" | "M" | "Q" | "H";
interface Style { fg: string; bg: string; level: Level; margin: number; size: number }
const STYLE: Style = { fg: "#0F172A", bg: "#FFFFFF", level: "M", margin: 2, size: 1024 };
const LEVEL_NOTE: Record<Level, string> = { L: "7% can be damaged", M: "15% can be damaged", Q: "25% can be damaged", H: "30% can be damaged (room for a logo)" };
const PRESETS = [
  { fg: "#0F172A", bg: "#FFFFFF" }, { fg: "#4F46E5", bg: "#FFFFFF" }, { fg: "#E1232E", bg: "#FFFFFF" },
  { fg: "#047857", bg: "#ECFDF5" }, { fg: "#7E22CE", bg: "#FAF5FF" }, { fg: "#FFFFFF", bg: "#0F172A" },
];

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <Field label={label}>
      <label className="flex h-11 cursor-pointer items-center gap-3 rounded-xl border border-line bg-surface px-2 transition hover:border-line-strong">
        <span className="relative size-7 shrink-0 overflow-hidden rounded-lg ring-1 ring-inset ring-black/10" style={{ background: value }}>
          <input type="color" value={value.slice(0, 7)} onChange={(e) => onChange(e.target.value.toUpperCase())} className="absolute inset-0 size-full cursor-pointer opacity-0" aria-label={label} />
        </span>
        <span className="font-mono text-[14px]">{value}</span>
      </label>
    </Field>
  );
}

function QrGenerator({ input }: ToolProps) {
  const [kind, setKind] = useStored<QrKind>("qr-kind", "url");
  const [text, setText] = useState(() => input ?? "Hello from TabkitTool 👋");
  const [url, setUrl] = useState(() => (input && /^https?:\/\//i.test(input.trim()) ? input.trim() : "https://example.com"));
  // Links and text reopen cleanly; Wi-Fi (has a password), contacts and the rest aren't saved.
  useRecord(kind === "url" ? url : kind === "text" ? text : "", { skip: kind !== "url" && kind !== "text" });
  const [wifi, setWifi] = useState<WifiInfo>({ ssid: "Office-WiFi", password: "", security: "WPA", hidden: false });
  const [contact, setContact] = useState<ContactInfo>({ first: "Dara", last: "Sok", phone: "+855 12 345 678", email: "dara@example.com", org: "", title: "", url: "" });
  const [email, setEmail] = useState<EmailInfo>({ to: "", subject: "", body: "" });
  const [sms, setSms] = useState<SmsInfo>({ phone: "", message: "" });
  const [phone, setPhone] = useState("");
  const [style, setStyle] = useStored<Style>("qr-style", STYLE);
  const s = { ...STYLE, ...style };
  const setS = (p: Partial<Style>) => setStyle({ ...s, ...p });

  const payload = useMemo(() => {
    switch (kind) {
      case "text": return text;
      case "url": return urlPayload(url);
      case "wifi": return wifiPayload(wifi);
      case "contact": return vcardPayload(contact);
      case "email": return emailPayload(email);
      case "sms": return smsPayload(sms);
      case "phone": return phonePayload(phone);
    }
  }, [kind, text, url, wifi, contact, email, sms, phone]);

  const [img, setImg] = useState<{ png: string; svg: string; version: number; modules: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    if (!payload) { setImg(null); setError(null); return; }
    const opts = { errorCorrectionLevel: s.level, margin: s.margin, color: { dark: s.fg, light: s.bg } };
    (async () => {
      try {
        const qr = QRCode.create(payload, { errorCorrectionLevel: s.level });
        const [png, svg] = await Promise.all([
          QRCode.toDataURL(payload, { ...opts, width: s.size }),
          QRCode.toString(payload, { ...opts, type: "svg" }),
        ]);
        if (live) { setImg({ png, svg, version: qr.version, modules: qr.modules.size }); setError(null); }
      } catch (e) {
        if (live) { setImg(null); setError(/too big|amount of data/i.test((e as Error).message) ? "Too much text for one QR code. Shorten it, or lower the error correction level." : (e as Error).message); }
      }
    })();
    return () => { live = false; };
  }, [payload, s.fg, s.bg, s.level, s.margin, s.size]);

  const fg = parseColor(s.fg), bg = parseColor(s.bg);
  const ratio = fg && bg ? contrast(fg, bg) : 21;
  const inverted = fg && bg ? (fg.r + fg.g + fg.b) > (bg.r + bg.g + bg.b) : false;
  const warnings = payloadWarnings(kind, payload);
  const name = kind === "wifi" ? `wifi-${wifi.ssid || "network"}` : kind === "contact" ? `contact-${contact.first || "card"}` : "qr-code";
  const file = name.replace(/[^\w-]+/g, "-").toLowerCase();

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[1.1fr_1fr]">
      <Stack>
        <Pane title="What should the code do?">
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
            {KINDS.map((k) => (
              <button key={k.value} type="button" aria-pressed={kind === k.value} onClick={() => setKind(k.value)}
                className={cx("group flex flex-col items-center gap-1.5 rounded-2xl border px-2 py-3 text-[12.5px] font-semibold transition",
                  kind === k.value ? "border-transparent bg-gradient-to-br from-fuchsia-500 to-pink-600 text-white shadow-lg shadow-pink-500/30"
                    : "border-line bg-surface text-muted hover:-translate-y-0.5 hover:border-line-strong hover:text-ink")}>
                <k.icon className="size-5 transition group-hover:scale-110" />{k.label}
              </button>
            ))}
          </div>

          <div key={kind} className="animate-rise flex flex-col gap-4">
            {kind === "text" && <Field label="Text" htmlFor="qr-text"><CodeArea id="qr-text" value={text} onChange={(e) => setText(e.target.value)} placeholder="Any text" /></Field>}
            {kind === "url" && <Field label="Web address" htmlFor="qr-url" hint="https:// is added if you leave it out."><TextInput id="qr-url" mono value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://example.com" /></Field>}
            {kind === "wifi" && (
              <>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Network name (SSID)" htmlFor="qr-ssid"><TextInput id="qr-ssid" value={wifi.ssid} onChange={(e) => setWifi({ ...wifi, ssid: e.target.value })} /></Field>
                  <Field label="Security" htmlFor="qr-sec">
                    <Select id="qr-sec" value={wifi.security} onChange={(e) => setWifi({ ...wifi, security: e.target.value as WifiInfo["security"] })} className="h-11 w-full">
                      <option value="WPA">WPA / WPA2 / WPA3</option><option value="WEP">WEP</option><option value="nopass">No password</option>
                    </Select>
                  </Field>
                </div>
                {wifi.security !== "nopass" && <Field label="Password" htmlFor="qr-pass"><TextInput id="qr-pass" value={wifi.password} onChange={(e) => setWifi({ ...wifi, password: e.target.value })} /></Field>}
                <Checkbox checked={wifi.hidden} onChange={(v) => setWifi({ ...wifi, hidden: v })} label="Hidden network" />
              </>
            )}
            {kind === "contact" && (
              <div className="grid gap-4 sm:grid-cols-2">
                {([["first", "First name"], ["last", "Last name"], ["phone", "Phone"], ["email", "Email"], ["org", "Company"], ["title", "Job title"]] as const).map(([k, l]) => (
                  <Field key={k} label={l} htmlFor={`qr-c-${k}`}><TextInput id={`qr-c-${k}`} value={contact[k]} onChange={(e) => setContact({ ...contact, [k]: e.target.value })} /></Field>
                ))}
                <div className="sm:col-span-2"><Field label="Website" htmlFor="qr-c-url"><TextInput id="qr-c-url" value={contact.url} onChange={(e) => setContact({ ...contact, url: e.target.value })} /></Field></div>
              </div>
            )}
            {kind === "email" && (
              <>
                <Field label="To" htmlFor="qr-to"><TextInput id="qr-to" value={email.to} onChange={(e) => setEmail({ ...email, to: e.target.value })} placeholder="name@example.com" /></Field>
                <Field label="Subject" htmlFor="qr-sub"><TextInput id="qr-sub" value={email.subject} onChange={(e) => setEmail({ ...email, subject: e.target.value })} /></Field>
                <Field label="Message" htmlFor="qr-body"><CodeArea id="qr-body" size="sm" value={email.body} onChange={(e) => setEmail({ ...email, body: e.target.value })} /></Field>
              </>
            )}
            {kind === "sms" && (
              <>
                <Field label="Phone number" htmlFor="qr-sms"><TextInput id="qr-sms" value={sms.phone} onChange={(e) => setSms({ ...sms, phone: e.target.value })} placeholder="+855 12 345 678" /></Field>
                <Field label="Message" htmlFor="qr-msg"><CodeArea id="qr-msg" size="sm" value={sms.message} onChange={(e) => setSms({ ...sms, message: e.target.value })} /></Field>
              </>
            )}
            {kind === "phone" && <Field label="Phone number" htmlFor="qr-tel"><TextInput id="qr-tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+855 12 345 678" /></Field>}
          </div>

          {warnings.map((w) => <Status key={w} kind="warn">{w}</Status>)}
          <Field label="Encoded text" action={<CopyButton text={payload} label="Copy" variant="ghost" size="sm" />}>
            <Output className="max-h-40 text-[12px]">{payload || " "}</Output>
          </Field>
        </Pane>

        <Pane title="Style">
          <div className="flex flex-wrap gap-2">
            {PRESETS.map((p) => (
              <button key={p.fg + p.bg} type="button" title={`${p.fg} on ${p.bg}`} onClick={() => setS(p)}
                className={cx("grid size-10 place-items-center rounded-xl ring-2 ring-offset-2 ring-offset-surface transition hover:scale-110",
                  s.fg === p.fg && s.bg === p.bg ? "ring-fuchsia-500" : "ring-line")} style={{ background: p.bg }}>
                <QrCode className="size-5" style={{ color: p.fg }} />
              </button>
            ))}
          </div>
          <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
            <ColorField label="Code colour" value={s.fg} onChange={(v) => setS({ fg: v })} />
            <Button variant="ghost" className="mb-0.5" onClick={() => setS({ fg: s.bg, bg: s.fg })} title="Swap colours" aria-label="Swap colours"><ArrowLeftRight /></Button>
            <ColorField label="Background" value={s.bg} onChange={(v) => setS({ bg: v })} />
          </div>
          {(ratio < 3 || inverted) && <Status kind="warn">{inverted ? "Light code on a dark background: some scanners cannot read inverted codes." : "Low contrast: scanners may struggle. Use a darker code colour."}</Status>}
          <Field label="Error correction" hint={LEVEL_NOTE[s.level]}>
            <Segmented size="sm" value={s.level} onChange={(v) => setS({ level: v })} options={(["L", "M", "Q", "H"] as Level[]).map((l) => ({ value: l, label: l }))} />
          </Field>
          <label className="grid grid-cols-[96px_1fr_40px] items-center gap-3 text-[13.5px] font-semibold">
            <span>Quiet zone</span>
            <input type="range" min={0} max={8} value={s.margin} onChange={(e) => setS({ margin: Number(e.target.value) })} className="accent-fuchsia-600" />
            <span className="text-right font-mono tabular-nums">{s.margin}</span>
          </label>
        </Pane>
      </Stack>

      <div className="lg:sticky lg:top-24">
        <Pane title="QR code">
          <div className="relative grid place-items-center overflow-hidden rounded-3xl bg-gradient-to-br from-fuchsia-500/10 via-indigo-500/10 to-sky-500/10 p-6 sm:p-10">
            <div aria-hidden="true" className="absolute -left-10 -top-10 size-40 rounded-full bg-fuchsia-500/20 blur-3xl" />
            <div aria-hidden="true" className="absolute -bottom-10 -right-10 size-40 rounded-full bg-sky-500/20 blur-3xl" />
            {img ? (
              <img key={img.png.length + payload} src={img.png} alt="QR code preview" width={320} height={320}
                className="animate-pop relative aspect-square w-full max-w-[320px] rounded-2xl shadow-2xl shadow-slate-900/20 [image-rendering:pixelated]" />
            ) : (
              <div className="relative grid aspect-square w-full max-w-[320px] place-items-center rounded-2xl border-2 border-dashed border-line-strong text-center text-[14px] text-muted">
                {error ?? "Fill in the details to make a code."}
              </div>
            )}
          </div>
          {error && <Status kind="err">{error}</Status>}
          <Row className="gap-x-2">
            <Button variant="primary" disabled={!img} onClick={() => img && download(`${file}.png`, dataUrlBlob(img.png), "image/png")}><Download />PNG</Button>
            <Button disabled={!img} onClick={() => img && download(`${file}.svg`, img.svg, "image/svg+xml")}><Download />SVG</Button>
            <Select aria-label="PNG size" value={String(s.size)} onChange={(e) => setS({ size: Number(e.target.value) })}>
              {[256, 512, 1024, 2048].map((n) => <option key={n} value={n}>{n} × {n} px</option>)}
            </Select>
          </Row>
          {img && <Figs items={[
            { label: "Version", value: img.version },
            { label: "Grid", value: `${img.modules} × ${img.modules}` },
            { label: "Characters", value: [...payload].length.toLocaleString("en-US") },
          ]} />}
          <Note>Codes are made on this device. Test a printed code with two different phones before you use it. For Bakong payments use the KHQR builder instead.</Note>
        </Pane>
      </div>
    </div>
  );
}

function dataUrlBlob(url: string): Blob {
  const [head, b64] = url.split(",");
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: /data:([^;]+)/.exec(head)?.[1] ?? "image/png" });
}

export const qrGenerator: ToolDef = {
  id: "qr-generator",
  cat: "web",
  name: "QR code generator",
  desc: "Make QR codes for links, text, Wi-Fi, contacts, email and SMS, with your colours. PNG or SVG.",
  keywords: "qr qrcode generator create make barcode wifi vcard contact link url sms email phone png svg print",
  icon: QrCode,
  component: QrGenerator,
};
