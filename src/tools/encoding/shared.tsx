/** Small helpers shared by the encoding tools (not in ui.tsx because only this category needs them). */
import { useEffect, useState, type ReactNode } from "react";
import { cx, Segmented } from "../../components/ui";
import { formatBytes } from "../../lib/bytes";

/** Largest text we put in a textarea; Copy and Download still use the full value. */
export const VIEW_LIMIT = 200_000;

/** Text for display, cut at VIEW_LIMIT characters. */
export function clip(s: string, limit = VIEW_LIMIT): { text: string; clipped: boolean } {
  return s.length > limit ? { text: s.slice(0, limit) + "\n…", clipped: true } : { text: s, clipped: false };
}

export const clipNote = (full: number) =>
  `Showing the first ${formatBytes(VIEW_LIMIT)} of ${formatBytes(full)} of text so the page stays fast. Copy and Download use the full value.`;

/** Reads a File into bytes. */
export async function readBytes(f: File): Promise<Uint8Array> {
  return new Uint8Array(await f.arrayBuffer());
}

/** Object URL for bytes, revoked when the bytes change or the component unmounts. */
export function useObjectUrl(bytes: Uint8Array | null, mime: string): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!bytes || !bytes.length) { setUrl(null); return; }
    const u = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }));
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [bytes, mime]);
  return url;
}

export type Backdrop = "checker" | "light" | "dark";

export function BackdropSwitch({ value, onChange }: { value: Backdrop; onChange: (v: Backdrop) => void }) {
  return <Segmented size="sm" value={value} onChange={onChange} options={[{ value: "checker", label: "Checker" }, { value: "light", label: "Light" }, { value: "dark", label: "Dark" }]} />;
}

const CHECKER = {
  backgroundImage: "conic-gradient(rgba(128,128,128,.22) 25%, transparent 0 50%, rgba(128,128,128,.22) 0 75%, transparent 0)",
  backgroundSize: "16px 16px",
};

/** Image preview box with a checkerboard (or plain) background so transparency shows. */
export function ImageStage({ backdrop, children, className }: { backdrop: Backdrop; children: ReactNode; className?: string }) {
  return (
    <div
      className={cx("grid min-h-56 place-items-center overflow-hidden rounded-xl border border-line p-4",
        backdrop === "light" ? "bg-white" : backdrop === "dark" ? "bg-slate-900" : "bg-surface", className)}
      style={backdrop === "checker" ? CHECKER : undefined}
    >
      {children}
    </div>
  );
}

/** Data URI for bytes. */
export const dataUri = (mime: string, b64: string) => `data:${mime};base64,${b64}`;

/** Two digits / thousands separators for dimensions. */
export const dims = (d: { width: number; height: number } | null) => (d ? `${Math.round(d.width).toLocaleString("en-US")} × ${Math.round(d.height).toLocaleString("en-US")}` : "–");

type Zoom = "auto" | "1" | "2" | "4";

/** Image preview with background and zoom controls. Small images are enlarged (pixel-sharp) by default. */
export function ImageView({ url, alt, onSize, onError }: { url: string; alt: string; onSize?: (d: { width: number; height: number }) => void; onError?: () => void }) {
  const [backdrop, setBackdrop] = useState<Backdrop>("checker");
  const [zoom, setZoom] = useState<Zoom>("auto");
  const [nat, setNat] = useState<{ url: string; w: number; h: number } | null>(null);
  const n = nat && nat.url === url ? nat : null;
  const factor = zoom === "auto" ? (n && n.w <= 48 && n.h <= 48 ? 4 : n && n.w <= 128 && n.h <= 128 ? 2 : 1) : Number(zoom);
  return (
    <div className="flex flex-col gap-3">
      <ImageStage backdrop={backdrop}>
        <img key={url} src={url} alt={alt}
          className="max-h-[420px] max-w-full object-contain"
          style={n ? { width: n.w * factor, imageRendering: factor > 1 ? "pixelated" : "auto" } : { minWidth: 16, minHeight: 16 }}
          onLoad={(e) => { const w = e.currentTarget.naturalWidth, h = e.currentTarget.naturalHeight; setNat({ url, w, h }); onSize?.({ width: w, height: h }); }}
          onError={onError} />
      </ImageStage>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Segmented size="sm" value={zoom} onChange={setZoom} options={[{ value: "auto", label: "Auto" }, { value: "1", label: "1×" }, { value: "2", label: "2×" }, { value: "4", label: "4×" }]} />
        <BackdropSwitch value={backdrop} onChange={setBackdrop} />
      </div>
    </div>
  );
}
