import { useEffect, useMemo, useRef, useState } from "react";
import { CornerDownLeft, Search, Sparkles } from "lucide-react";
import { useApp } from "../core/app";
import { catById } from "../core/cats";
import { detect, search } from "../core/registry";
import type { ToolDef } from "../core/types";
import { ToolIcon } from "./ToolIcon";
import { Kbd } from "./Header";
import { cx } from "./ui";

interface Item { tool: ToolDef; note: string; detected: boolean }

export function Palette() {
  const { paletteOpen, setPaletteOpen, openTool } = useApp();
  const [q, setQ] = useState("");
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  // global shortcuts: Cmd/Ctrl+K anywhere, "/" when not typing
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      const typing = !!el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPaletteOpen(true); }
      else if (e.key === "/" && !typing) { e.preventDefault(); setPaletteOpen(true); }
    };
    document.addEventListener("keydown", on);
    return () => document.removeEventListener("keydown", on);
  }, [setPaletteOpen]);

  useEffect(() => {
    if (paletteOpen) { setQ(""); setIndex(0); requestAnimationFrame(() => inputRef.current?.focus()); }
  }, [paletteOpen]);

  const items: Item[] = useMemo(() => {
    const found = search(q).map((tool) => ({ tool, note: tool.desc, detected: false }));
    if (q.trim().length < 6) return found;
    const det = detect(q).map((m) => ({ tool: m.tool, note: m.note, detected: true }));
    return [...det, ...found.filter((f) => !det.some((d) => d.tool.id === f.tool.id))];
  }, [q]);

  useEffect(() => {
    listRef.current?.querySelector("[aria-selected=true]")?.scrollIntoView({ block: "nearest" });
  }, [index, items]);

  if (!paletteOpen) return null;
  const choose = (it: Item) => { setPaletteOpen(false); openTool(it.tool.id, it.detected ? q : null); };

  return (
    <div className="animate-fade fixed inset-0 z-50 flex items-start justify-center bg-slate-950/40 px-4 pt-[12vh] backdrop-blur-sm"
      onMouseDown={(e) => { if (e.target === e.currentTarget) setPaletteOpen(false); }}>
      <div role="dialog" aria-modal="true" aria-label="Search tools" className="animate-pop w-full max-w-xl overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl shadow-slate-950/30">
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Search className="size-5 shrink-0 text-faint" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => { setQ(e.target.value); setIndex(0); }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setIndex((i) => Math.min(i + 1, items.length - 1)); }
              else if (e.key === "ArrowUp") { e.preventDefault(); setIndex((i) => Math.max(i - 1, 0)); }
              else if (e.key === "Enter" && items[index]) { e.preventDefault(); choose(items[index]); }
              else if (e.key === "Escape") setPaletteOpen(false);
            }}
            placeholder="Search tools, or paste a value…"
            role="combobox"
            aria-expanded="true"
            aria-controls="pal-list"
            spellCheck={false}
            autoComplete="off"
            className="h-14 flex-1 bg-transparent text-[16px] text-ink outline-none placeholder:text-faint"
          />
          <Kbd>Esc</Kbd>
        </div>
        <ul id="pal-list" role="listbox" ref={listRef} className="m-0 max-h-[min(60vh,440px)] list-none overflow-auto p-1.5">
          {items.length === 0 && <li className="px-3 py-6 text-center text-[14px] text-muted">No tool matches. Try “base64”, “jwt” or “khqr”.</li>}
          {items.map((it, i) => (
            <li key={it.tool.id + it.detected} role="option" aria-selected={i === index}
              onMouseMove={() => setIndex(i)} onClick={() => choose(it)}
              className={cx("flex cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2", i === index && "bg-indigo-50 dark:bg-indigo-500/10")}>
              <ToolIcon tool={it.tool} size="sm" />
              <span className="min-w-0 flex-1">
                <b className="flex items-center gap-2 text-[14px] font-semibold">{it.tool.name}{it.detected && <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-1.5 text-[11px] text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300"><Sparkles className="size-3" />Detected</span>}</b>
                <small className="block truncate text-[12.5px] text-muted">{it.note}</small>
              </span>
              <span className="hidden text-[12px] text-faint sm:block">{catById[it.tool.cat].name}</span>
              {i === index && <CornerDownLeft className="size-4 text-faint" />}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
