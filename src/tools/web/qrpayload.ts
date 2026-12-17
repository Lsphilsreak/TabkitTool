/** Text payloads that phone cameras understand when scanned as a QR code. Pure, safe in Node tests. */

export type QrKind = "text" | "url" | "wifi" | "contact" | "email" | "sms" | "phone";

export interface WifiInfo { ssid: string; password: string; security: "WPA" | "WEP" | "nopass"; hidden: boolean }
export interface ContactInfo { first: string; last: string; phone: string; email: string; org: string; title: string; url: string }
export interface EmailInfo { to: string; subject: string; body: string }
export interface SmsInfo { phone: string; message: string }

/** Wi-Fi fields escape \ ; , : and " with a backslash. */
const wifiEscape = (s: string) => s.replace(/([\\;,:"])/g, "\\$1");

export function wifiPayload(w: WifiInfo): string {
  const parts = [`T:${w.security}`, `S:${wifiEscape(w.ssid)}`];
  if (w.security !== "nopass") parts.push(`P:${wifiEscape(w.password)}`);
  if (w.hidden) parts.push("H:true");
  return `WIFI:${parts.join(";")};;`;
}

/** vCard text values escape \ , ; and new lines. */
const vEscape = (s: string) => s.replace(/\\/g, "\\\\").replace(/([,;])/g, "\\$1").replace(/\r?\n/g, "\\n");

export function vcardPayload(c: ContactInfo): string {
  const full = [c.first, c.last].filter(Boolean).join(" ");
  const lines = ["BEGIN:VCARD", "VERSION:3.0", `N:${vEscape(c.last)};${vEscape(c.first)};;;`, `FN:${vEscape(full)}`];
  if (c.org) lines.push(`ORG:${vEscape(c.org)}`);
  if (c.title) lines.push(`TITLE:${vEscape(c.title)}`);
  if (c.phone) lines.push(`TEL;TYPE=CELL:${c.phone.replace(/[^\d+]/g, "")}`);
  if (c.email) lines.push(`EMAIL:${c.email.trim()}`);
  if (c.url) lines.push(`URL:${c.url.trim()}`);
  lines.push("END:VCARD");
  return lines.join("\n");
}

export function emailPayload(e: EmailInfo): string {
  const q = [e.subject && `subject=${encodeURIComponent(e.subject)}`, e.body && `body=${encodeURIComponent(e.body)}`].filter(Boolean).join("&");
  return `mailto:${e.to.trim()}${q ? "?" + q : ""}`;
}

export const smsPayload = (s: SmsInfo) => `SMSTO:${s.phone.replace(/[^\d+]/g, "")}:${s.message}`;
export const phonePayload = (p: string) => `tel:${p.replace(/[^\d+]/g, "")}`;

/** Adds https:// to a bare domain such as "example.com/path". */
export function urlPayload(u: string): string {
  const t = u.trim();
  if (!t || /^[a-z][a-z0-9+.-]*:/i.test(t)) return t;
  return "https://" + t;
}

/** Problems worth a warning before someone prints the code. */
export function payloadWarnings(kind: QrKind, payload: string): string[] {
  const w: string[] = [];
  if (kind === "url" && payload && !/^https?:\/\/[^\s/]+\.[^\s/]+/i.test(payload)) w.push("This does not look like a full web address.");
  if (kind === "email" && !/^mailto:[^@\s]+@[^@\s]+\.[^@\s?]+/i.test(payload)) w.push("Add a valid email address.");
  if ((kind === "sms" || kind === "phone") && !/\d{6,}/.test(payload)) w.push("Add a phone number, with the country code (+855…).");
  if (kind === "wifi" && /S:;/.test(payload)) w.push("Add the network name (SSID).");
  return w;
}
