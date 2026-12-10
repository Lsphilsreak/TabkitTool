import { useEffect, useRef, useState } from "react";
import { Moon, Search, Star, Sun } from "lucide-react";
import { useApp } from "../core/app";
import { catById } from "../core/cats";
import { toolById } from "../core/registry";
import { isMac } from "../lib/browser";
import { Logo } from "./Logo";
import { ToolIcon } from "./ToolIcon";

export function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="rounded-md border border-b-2 border-line bg-bg px-1.5 py-px font-sans text-[11px] font-semibold text-muted">{children}</kbd>;
}

function PinMenu() {
  const { pins, openTool } = useApp();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);
  return (
    <div className="relative" ref={ref}>
      <button type="button" aria-label="Pinned tools" aria-expanded={open} onClick={() => setOpen(!open)}
        className="grid size-10 place-items-center rounded-xl text-muted transition hover:bg-sunk hover:text-ink">
        <Star className="size-[18px] fill-amber-400 text-amber-400" />
      </button>
      {open && (
        <div className="animate-pop absolute right-0 top-[calc(100%+8px)] z-30 w-80 rounded-2xl border border-line bg-surface p-1.5 shadow-2xl shadow-slate-900/15">
          <p className="px-3 pb-1 pt-2 text-[11.5px] font-semibold uppercase tracking-wider text-faint">Pinned</p>
          {pins.length === 0 && <p className="px-3 py-2 text-[14px] text-muted">No pinned tools yet. Use the star on any tool to keep it here.</p>}
          {pins.map((id) => {
            const t = toolById[id];
            return (
              <button key={id} type="button" onClick={() => { setOpen(false); openTool(id); }}
                className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left hover:bg-sunk">
                <ToolIcon tool={t} size="sm" />
                <span className="min-w-0 flex-1"><b className="block text-[14px] font-semibold">{t.name}</b><small className="block text-[12.5px] text-muted">{catById[t.cat].name}</small></span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function Header() {
  const { goHome, dark, toggleTheme, setPaletteOpen } = useApp();
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-bg/75 backdrop-blur-xl backdrop-saturate-150">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:px-6 lg:px-8">
        <a href="#" onClick={(e) => { e.preventDefault(); goHome(); }} className="flex items-center gap-2.5 rounded-lg text-[17px] font-bold tracking-tight">
          <Logo />
          TabkitTool
        </a>
        <div className="ml-auto flex items-center gap-1">
          <button type="button" onClick={() => setPaletteOpen(true)} aria-label="Search tools"
            className="mr-1 flex h-10 items-center gap-2.5 rounded-xl border border-line bg-surface px-3 text-[14px] text-faint shadow-sm shadow-slate-900/[.03] transition hover:border-line-strong hover:text-muted sm:w-64">
            <Search className="size-4" />
            <span className="hidden flex-1 text-left sm:block">Search tools…</span>
            <span className="hidden items-center gap-1 sm:flex"><Kbd>{isMac ? "⌘" : "Ctrl"}</Kbd><Kbd>K</Kbd></span>
          </button>
          <PinMenu />
          <button type="button" onClick={toggleTheme} aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
            className="grid size-10 place-items-center rounded-xl text-muted transition hover:bg-sunk hover:text-ink">
            {dark ? <Sun className="size-[18px]" /> : <Moon className="size-[18px]" />}
          </button>
        </div>
      </div>
      <div className="scroll-progress" aria-hidden="true" />
    </header>
  );
}
