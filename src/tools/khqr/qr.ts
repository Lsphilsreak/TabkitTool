/** Browser-only QR helpers: render (qrcode), scan (jsqr) and the KHQR card picture. */
import QRCode from "qrcode";
import jsQR from "jsqr";

export const QR_OPTS = { errorCorrectionLevel: "M" as const, margin: 2 };

/** PNG data URL of a QR code, or throws (for example when the text is too long). */
export function qrDataUrl(text: string, width = 600): Promise<string> {
  return QRCode.toDataURL(text, { ...QR_OPTS, width, color: { dark: "#000000ff", light: "#ffffffff" } });
}

export function dataUrlToBlob(url: string): Blob {
  const [head, b64] = url.split(",");
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: /data:([^;]+)/.exec(head)?.[1] ?? "image/png" });
}

export function canvasToBlob(c: HTMLCanvasElement): Promise<Blob> {
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Could not create the PNG."))), "image/png"));
}

/** Draw QR modules (no quiet zone) into a square at x,y of the given size. */
function drawModules(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number) {
  const qr = QRCode.create(text, { errorCorrectionLevel: "M" });
  const n = qr.modules.size;
  const cell = size / n;
  ctx.fillStyle = "#000";
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (qr.modules.get(r, c)) {
        // round edges to whole pixels so neighbouring modules do not leave hairline gaps
        const x0 = Math.round(x + c * cell), y0 = Math.round(y + r * cell);
        ctx.fillRect(x0, y0, Math.round(x + (c + 1) * cell) - x0, Math.round(y + (r + 1) * cell) - y0);
      }
    }
  }
}

export interface CardInfo { text: string; name: string; amount: string; currency: string }

const FONT = `"Inter Variable", ui-sans-serif, system-ui, -apple-system, "Segoe UI", "Khmer OS", sans-serif`;
export const CARD_W = 300;
export const CARD_H = 446;
export const KHQR_RED = "#E1232E";

export async function loadCardFonts() {
  try { await Promise.all([document.fonts.load(`800 22px ${FONT}`), document.fonts.load(`500 13px ${FONT}`)]); } catch { /* use fallback fonts */ }
}

function fitText(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(t + "…").width > max) t = t.slice(0, -1);
  return t + "…";
}

/** A payment card: red header with "KHQR", merchant name, amount, dashed line, QR. */
export function drawCard(info: CardInfo, scale = 2): HTMLCanvasElement {
  const W = CARD_W, H = CARD_H, HEAD = 58, R = 18;
  const c = document.createElement("canvas");
  c.width = W * scale; c.height = H * scale;
  const ctx = c.getContext("2d")!;
  ctx.scale(scale, scale);

  // card
  ctx.save();
  ctx.beginPath(); ctx.roundRect(0, 0, W, H, R); ctx.clip();
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H);
  // header with a folded corner at the bottom right
  ctx.fillStyle = KHQR_RED;
  ctx.fillRect(0, 0, W, HEAD);
  ctx.beginPath(); ctx.moveTo(W - 34, HEAD); ctx.lineTo(W, HEAD); ctx.lineTo(W, HEAD + 22); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.font = `800 22px ${FONT}`;
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText("KHQR", W / 2, HEAD / 2 + 1);

  // name + amount
  const pad = 26;
  ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#5b6478";
  ctx.font = `500 13px ${FONT}`;
  ctx.fillText(fitText(ctx, info.name || "Merchant name", W - pad * 2 - 20), pad, HEAD + 32);
  if (info.amount) {
    ctx.fillStyle = "#0f172a";
    ctx.font = `800 26px ${FONT}`;
    const amt = fitText(ctx, info.amount, W - pad * 2 - 50);
    ctx.fillText(amt, pad, HEAD + 66);
    const w = ctx.measureText(amt).width;
    ctx.font = `600 13px ${FONT}`;
    ctx.fillStyle = "#5b6478";
    ctx.fillText(info.currency, pad + w + 6, HEAD + 66);
  } else {
    ctx.fillStyle = "#8b93a7";
    ctx.font = `500 14px ${FONT}`;
    ctx.fillText(`Any amount, ${info.currency}`, pad, HEAD + 62);
  }

  // dashed divider
  ctx.strokeStyle = "#c8ccd6"; ctx.lineWidth = 1; ctx.setLineDash([6, 5]);
  ctx.beginPath(); ctx.moveTo(0, HEAD + 92.5); ctx.lineTo(W, HEAD + 92.5); ctx.stroke();
  ctx.setLineDash([]);

  // QR
  const q = W - 64;
  try { drawModules(ctx, info.text, (W - q) / 2, HEAD + 118, q); } catch { /* text too long: leave blank */ }
  ctx.restore();
  return c;
}

/** Read the first QR code in an image file. Returns null when none is found. */
export async function scanQrImage(file: Blob): Promise<string | null> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    try { await img.decode(); } catch { throw new Error("This file is not an image the browser can read."); }
    const W = img.naturalWidth, H = img.naturalHeight;
    // small first (fast, and helps with noisy photos), then larger
    for (const max of [900, 1600, 2600]) {
      const k = Math.min(1, max / Math.max(W, H));
      const w = Math.max(1, Math.round(W * k)), h = Math.max(1, Math.round(H * k));
      const c = document.createElement("canvas");
      c.width = w; c.height = h;
      const ctx = c.getContext("2d", { willReadFrequently: true })!;
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h); // transparent PNGs: white background
      ctx.drawImage(img, 0, 0, w, h);
      const data = ctx.getImageData(0, 0, w, h);
      const r = jsQR(data.data, w, h, { inversionAttempts: "attemptBoth" });
      if (r?.data) return r.data;
      if (k === 1) break;
    }
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}
