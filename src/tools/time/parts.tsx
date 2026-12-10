/** Small pieces shared by the time tools. */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";
import { copyText } from "../../lib/browser";
import { cx } from "../../components/ui";

/** Re-renders every `ms` milliseconds (paused when `on` is false); returns the current time. */
export function useNow(ms = 1000, on = true): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms, on]);
  return now;
}

/** Square icon button that copies a value (string, or a function read at click time). */
export function IconCopy({ text, label }: { text: string | (() => string); label: string }) {
  const [done, setDone] = useState(false);
  const t = useRef<ReturnType<typeof setTimeout>>(undefined);
  return (
    <button type="button" aria-label={label} title={label} disabled={text === ""}
      onClick={async () => { if (await copyText(typeof text === "function" ? text() : text)) { setDone(true); clearTimeout(t.current); t.current = setTimeout(() => setDone(false), 1200); } }}
      className={cx("inline-grid size-7 shrink-0 place-items-center rounded-lg text-faint transition hover:bg-sunk hover:text-ink disabled:opacity-40",
        done && "text-emerald-600 dark:text-emerald-400")}>
      {done ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
    </button>
  );
}

export interface CopyRowItem { k: ReactNode; v: ReactNode; copy?: string; mono?: boolean; sub?: ReactNode }

/** Label / value table with a copy button on each row. */
export function CopyTable({ rows, label }: { rows: CopyRowItem[]; label?: string }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-line">
      <table className="w-full border-collapse text-[13.5px]" aria-label={label}>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-line last:border-0 even:bg-sunk/60">
              <th className="w-px whitespace-nowrap px-3.5 pb-2 pt-[13px] text-left align-top text-[13px] font-semibold text-muted">{r.k}</th>
              <td className="px-3.5 py-2 align-top">
                <span className="flex items-start justify-between gap-2">
                  <span className="min-w-0 pt-[5px]">
                    <span className={cx("break-all", r.mono !== false && "font-mono text-[12.5px]")}>{r.v}</span>
                    {r.sub && <span className="block text-[12.5px] text-muted">{r.sub}</span>}
                  </span>
                  {r.copy != null && <IconCopy text={r.copy} label={`Copy ${typeof r.k === "string" ? r.k.toLowerCase() : "value"}`} />}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
