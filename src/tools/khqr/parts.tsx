/** Small pieces shared by the KHQR tools. */
import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { copyText } from "../../lib/browser";
import { cx } from "../../components/ui";
import { qrDataUrl } from "./qr";

/** QR code PNG data URL for `text`, rendered after a short pause while typing. */
export function useQr(text: string, width = 600): { url: string; error: string | null } {
  const [state, setState] = useState<{ url: string; error: string | null }>({ url: "", error: null });
  useEffect(() => {
    if (!text) { setState({ url: "", error: null }); return; }
    let live = true;
    const t = setTimeout(() => {
      qrDataUrl(text, width).then(
        (url) => { if (live) setState({ url, error: null }); },
        (e: Error) => { if (live) setState({ url: "", error: /too big|amount of data/i.test(e.message) ? "Too much data for a QR code." : e.message }); },
      );
    }, 120);
    return () => { live = false; clearTimeout(t); };
  }, [text, width]);
  return state;
}

/** Re-renders every `ms` milliseconds; returns the current time. */
export function useNow(ms = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

/** Square icon button that copies a value. */
export function IconCopy({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  const t = useRef<ReturnType<typeof setTimeout>>(undefined);
  return (
    <button type="button" aria-label={label} title={label} disabled={!text}
      onClick={async () => { if (await copyText(text)) { setDone(true); clearTimeout(t.current); t.current = setTimeout(() => setDone(false), 1200); } }}
      className={cx("inline-grid size-7 shrink-0 place-items-center rounded-lg text-faint transition hover:bg-sunk hover:text-ink disabled:opacity-40",
        done && "text-emerald-600 dark:text-emerald-400")}>
      {done ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
    </button>
  );
}

/** A QR image on a white tile (stays white in dark mode so phones can scan it). */
export function QrTile({ url, error, size = 176, alt }: { url: string; error: string | null; size?: number; alt: string }) {
  return (
    <div className="grid shrink-0 place-items-center overflow-hidden rounded-xl border border-line bg-white p-1.5" style={{ width: size, height: size }}>
      {url ? <img src={url} alt={alt} className="size-full [image-rendering:pixelated]" />
        : <span className="px-3 text-center text-[12.5px] text-slate-500">{error ?? "No QR yet"}</span>}
    </div>
  );
}
