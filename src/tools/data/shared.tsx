/** Small UI pieces shared by the data tools (not in components/ui.tsx). */
import type { ReactNode } from "react";
import { FileUp } from "lucide-react";
import { Button, cx, Status } from "../../components/ui";
import { lineAt, offsetOf, type PosError } from "./text";

const WINDOW = 72;

/** The offending line with a caret under the error column, plus the line before it for context. */
export function ErrorExcerpt({ text, line, col }: { text: string; line: number; col: number }) {
  const raw = lineAt(text, line);
  // Long (minified) lines: show a window around the column.
  let start = 0;
  if (raw.length > WINDOW && col > WINDOW - 20) start = Math.min(col - 1 - Math.floor(WINDOW / 2), Math.max(raw.length - WINDOW, 0));
  start = Math.max(start, 0);
  const end = Math.min(raw.length, start + WINDOW);
  const pre = start > 0 ? "…" : "";
  const post = end < raw.length ? "…" : "";
  const shown = pre + raw.slice(start, end).replace(/\t/g, " ") + post;
  const caretAt = pre.length + Math.min(Math.max(col - 1 - start, 0), end - start);
  const prev = line > 1 && raw.length <= WINDOW ? lineAt(text, line - 1).replace(/\t/g, " ") : null;
  const width = String(line).length;
  const num = (n: number | string) => String(n).padStart(width, " ");
  return (
    <pre aria-label={`Line ${line}, column ${col}`} className="m-0 overflow-x-auto rounded-xl border border-red-500/25 bg-red-500/[.06] px-3.5 py-2.5 font-mono text-[12.5px] leading-relaxed text-ink">
      {prev !== null && prev.length <= WINDOW * 1.5 && <span className="text-faint">{num(line - 1)} │ {prev}{"\n"}</span>}
      <span className="text-faint">{num(line)} │ </span>{shown}{"\n"}
      <span className="font-bold text-red-600 dark:text-red-400">{" ".repeat(width)}   {" ".repeat(caretAt)}^</span>
    </pre>
  );
}

/** Error status + excerpt + "Go to error" (selects the position in the textarea). */
export function ErrorBlock({ text, error, areaId, prefix }: { text: string; error: PosError; areaId?: string; prefix?: string }) {
  const go = () => {
    const ta = areaId ? (document.getElementById(areaId) as HTMLTextAreaElement | null) : null;
    if (!ta) return;
    const at = offsetOf(text, error.line, error.col);
    ta.focus();
    ta.setSelectionRange(at, Math.min(at + 1, text.length));
    // Scroll the line into view: approximate by line height.
    const lh = parseFloat(getComputedStyle(ta).lineHeight) || 20;
    ta.scrollTop = Math.max(0, (error.line - 4) * lh);
  };
  return (
    <div className="flex flex-col gap-2">
      <Status kind="err">
        {prefix}Line {error.line}, column {error.col}: {error.message}
        {areaId && <button type="button" onClick={go} className="ml-2 whitespace-nowrap font-semibold text-indigo-600 underline-offset-2 hover:underline dark:text-indigo-400">Go to error</button>}
      </Status>
      <ErrorExcerpt text={text} line={error.line} col={error.col} />
    </div>
  );
}

/** "Open file" button that reads a text file into a callback. */
export function OpenFileButton({ onText, accept, label = "Open file" }: { onText: (text: string, name: string) => void; accept?: string; label?: string }) {
  return (
    <label className="inline-flex">
      <input type="file" accept={accept} className="peer sr-only"
        onChange={async (e) => { const f = e.target.files?.[0]; if (f) onText(await f.text(), f.name); e.target.value = ""; }} />
      <span className={cx("inline-flex h-8 cursor-pointer items-center gap-2 whitespace-nowrap rounded-lg border border-line bg-surface px-3 text-[13px] font-semibold text-ink shadow-sm shadow-slate-900/[.03] transition hover:border-line-strong hover:bg-sunk",
        "peer-focus-visible:ring-4 peer-focus-visible:ring-indigo-500/25 [&_svg]:size-4")}>
        <FileUp />{label}
      </span>
    </label>
  );
}

/** Row of small clickable chips (example queries, quick actions). */
export function Chips({ label, items, onPick }: { label?: ReactNode; items: { value: string; label?: ReactNode; title?: string }[]; onPick: (v: string) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-[12.5px] text-muted">
      {label && <span className="mr-0.5">{label}</span>}
      {items.map((it) => (
        <button key={it.value} type="button" title={it.title} onClick={() => onPick(it.value)}
          className="rounded-lg border border-line bg-sunk px-2 py-0.5 font-mono text-[12px] text-ink transition hover:border-indigo-300 hover:bg-indigo-50 dark:hover:border-indigo-500/40 dark:hover:bg-indigo-500/10">
          {it.label ?? it.value}
        </button>
      ))}
    </div>
  );
}

/** Icon-only secondary button with an accessible label. */
export function IconButton({ label, onClick, children, disabled }: { label: string; onClick: () => void; children: ReactNode; disabled?: boolean }) {
  return <Button size="sm" variant="secondary" onClick={onClick} disabled={disabled} aria-label={label} title={label}>{children}</Button>;
}
