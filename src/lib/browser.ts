/** Browser-only helpers: clipboard, toast, download. */

type ToastFn = (text: string, kind?: "ok" | "err") => void;
let toastImpl: ToastFn = () => {};
export const setToastImpl = (fn: ToastFn) => { toastImpl = fn; };
export const toast: ToastFn = (text, kind = "ok") => toastImpl(text, kind);

export async function copyText(text: string): Promise<boolean> {
  if (!text) return false;
  let ok = false;
  try {
    await navigator.clipboard.writeText(text);
    ok = true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.cssText = "position:fixed;opacity:0";
    document.body.append(ta);
    ta.select();
    try { ok = document.execCommand("copy"); } catch { ok = false; }
    ta.remove();
  }
  toast(ok ? "Copied to clipboard" : "Copy failed", ok ? "ok" : "err");
  return ok;
}

export function download(filename: string, data: BlobPart | Blob, mime = "application/octet-stream") {
  const blob = data instanceof Blob ? data : new Blob([data], { type: mime });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
