import { useEffect, useRef, useState } from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import { setToastImpl } from "../lib/browser";
import { cx } from "./ui";

export function Toaster() {
  const [t, setT] = useState<{ text: string; kind: "ok" | "err"; id: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    setToastImpl((text, kind = "ok") => {
      setT({ text, kind, id: Date.now() });
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setT(null), 1800);
    });
  }, []);
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+96px)] z-[60] md:bottom-6 flex justify-center px-4">
      {t && (
        <div key={t.id} className="animate-pop flex items-center gap-2 rounded-full bg-slate-900 px-4 py-2.5 text-[14px] font-semibold text-white shadow-xl shadow-slate-900/25 dark:bg-white dark:text-slate-900">
          {t.kind === "ok" ? <CheckCircle2 className="size-4 text-emerald-400 dark:text-emerald-600" /> : <XCircle className={cx("size-4 text-red-400")} />}
          {t.text}
        </div>
      )}
    </div>
  );
}
