import { useEffect, useRef, useState } from "react";
import { Search, Star } from "lucide-react";
import { useApp } from "../core/app";
import { catById } from "../core/cats";
import { toolById } from "../core/registry";
import { isMac } from "../lib/browser";
import { Logo } from "./Logo";
import { ToolIcon } from "./ToolIcon";
import { ThemeToggle } from "./ThemeToggle";
import { MobileMenu, NavBar } from "./NavMenu";
import { AmbientMenu } from "./Ambient";
import { HistoryButton } from "./HistoryButton";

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
        <div className="animate-pop absolute left-0 top-[calc(100%+8px)] z-30 w-[min(20rem,calc(100vw-2rem))] md:left-auto md:right-0 rounded-2xl border border-line bg-surface p-1.5 shadow-2xl shadow-slate-900/15">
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
  const { goHome, setPaletteOpen } = useApp();
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-bg/75 backdrop-blur-xl backdrop-saturate-150">
      {/* Phones and small tablets: search + sounds | logo (centred) | theme + menu.
          md and up: logo | menu bar | search, pins, sounds, theme. */}
      <div className="mx-auto grid h-16 max-w-7xl grid-cols-[1fr_auto_1fr] items-center gap-2 px-4 sm:px-6 md:flex md:gap-3 lg:px-8">
        <div className="order-1 flex items-center gap-1 justify-self-start md:order-3">
          <button type="button" onClick={() => setPaletteOpen(true)} aria-label="Search tools"
            className="flex h-10 items-center gap-2.5 rounded-xl border border-line bg-surface px-3 text-[14px] text-faint shadow-sm shadow-slate-900/[.03] transition hover:border-line-strong hover:text-muted sm:max-md:w-40 md:mr-1 xl:w-56">
            <Search className="size-4" />
            <span className="hidden flex-1 text-left sm:max-md:block xl:block">Search tools…</span>
            <span className="hidden items-center gap-1 xl:flex"><Kbd>{isMac ? "⌘" : "Ctrl"}</Kbd><Kbd>K</Kbd></span>
          </button>
          {/* Phones have Pinned in the bottom tab bar, so the sound button takes the star's place. */}
          <div className="hidden md:block"><PinMenu /></div>
          <AmbientMenu />
        </div>
        <a href="#" onClick={(e) => { e.preventDefault(); goHome(); }}
          className="order-2 flex items-center gap-2.5 justify-self-center rounded-lg text-[17px] font-bold tracking-tight md:order-1">
          <Logo />
          TabkitTool
        </a>
        <div className="hidden flex-1 justify-center md:order-2 md:flex"><NavBar /></div>
        <div className="order-3 flex items-center gap-1 justify-self-end md:order-4">
          <div className="hidden md:block"><HistoryButton /></div>
          <ThemeToggle className="size-10 rounded-xl hover:bg-sunk" />
          <MobileMenu />
        </div>
      </div>
      <div className="scroll-progress" aria-hidden="true" />
    </header>
  );
}
