import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Clock, Home as HomeIcon, LayoutGrid, Menu, Search, Star, X } from "lucide-react";
import { useApp } from "../core/app";
import { catById } from "../core/cats";
import { toolById } from "../core/registry";
import { ToolIcon } from "./ToolIcon";
import { cx } from "./ui";

type Tab = "home" | "tools" | "pins" | "menu";

/** Which part of the site is showing: the home hero, or the tool list / a tool page. */
function useSection(): "home" | "tools" | "none" {
  const { route } = useApp();
  const [inTools, setInTools] = useState(false);
  useEffect(() => {
    if (route) return;
    const check = () => {
      const t = document.getElementById("tools");
      setInTools(!!t && t.getBoundingClientRect().top < innerHeight * 0.5);
    };
    check();
    window.addEventListener("scroll", check, { passive: true });
    return () => window.removeEventListener("scroll", check);
  }, [route]);
  if (route === "history") return "none";
  return route || inTools ? "tools" : "home";
}

/** Hides when scrolling down a page, shows again on any scroll up. */
function useHideOnScroll(): boolean {
  const [hidden, setHidden] = useState(false);
  const last = useRef(0);
  useEffect(() => {
    last.current = scrollY;
    const on = () => {
      const y = scrollY;
      const dy = y - last.current;
      if (Math.abs(dy) < 6) return;
      setHidden(dy > 0 && y > 240 && y + innerHeight < document.documentElement.scrollHeight - 80);
      last.current = y;
    };
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  return hidden;
}

/**
 * App-style bottom navigation for phones and small tablets: Home, Tools, a raised Search button,
 * Pinned (a bottom sheet) and Menu (the side drawer). A glow slides to the active tab.
 */
export function TabBar() {
  const { goHome, setPaletteOpen, paletteOpen } = useApp();
  const section = useSection();
  const hidden = useHideOnScroll();
  const [pinsOpen, setPinsOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [bump, setBump] = useState<{ tab: string; n: number }>({ tab: "", n: 0 });

  useEffect(() => {
    const on = (e: Event) => setMenuOpen((e as CustomEvent<boolean>).detail);
    window.addEventListener("dt-menu-state", on);
    return () => window.removeEventListener("dt-menu-state", on);
  }, []);

  const active: Tab | "none" = menuOpen ? "menu" : pinsOpen ? "pins" : section;
  const tap = (tab: string, fn: () => void) => { setBump((b) => ({ tab, n: b.n + 1 })); fn(); };

  // Slots 0..4; the glow sits behind the active one (Search, slot 2, has its own look).
  const slot = active === "none" ? null : { home: 0, tools: 1, pins: 3, menu: 4 }[active];

  return (
    <>
      <nav aria-label="Quick navigation"
        className={cx("fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(10px,env(safe-area-inset-bottom))] transition-transform duration-500 ease-[cubic-bezier(.16,1,.3,1)] md:hidden",
          (hidden && !pinsOpen) || paletteOpen ? "translate-y-[140%]" : "translate-y-0")}>
        <div className="relative mx-auto max-w-md">
          {/* glass bar */}
          <div className="absolute inset-0 rounded-[26px] border border-white/60 bg-surface/80 shadow-[0_10px_40px_-8px_rgba(15,23,42,.35)] backdrop-blur-2xl backdrop-saturate-150 dark:border-white/10 dark:bg-surface/75 dark:shadow-[0_10px_40px_-6px_rgba(0,0,0,.7)]" />
          {/* thin gradient line along the top edge */}
          <div aria-hidden="true" className="text-shimmer absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-violet-500/70 to-transparent" />

          <div className="relative grid h-[68px] grid-cols-5 items-center">
            {/* sliding glow behind the active tab */}
            <span aria-hidden="true" className="pointer-events-none absolute top-1/2 h-12 w-[calc(20%-10px)] -translate-y-1/2 rounded-[18px] bg-gradient-to-br from-indigo-500/15 to-fuchsia-500/15 ring-1 ring-inset ring-indigo-500/20 transition-all duration-500 ease-[cubic-bezier(.34,1.4,.64,1)] dark:from-indigo-400/20 dark:to-fuchsia-400/20"
              style={{ left: `calc(${(slot ?? 2) * 20}% + 5px)`, opacity: slot == null ? 0 : 1 }} />

            <TabButton label="Home" active={active === "home"} bump={bump} id="home"
              onClick={() => tap("home", () => { setPinsOpen(false); goHome(); })}><HomeIcon /></TabButton>
            <TabButton label="Tools" active={active === "tools"} bump={bump} id="tools"
              onClick={() => tap("tools", () => { setPinsOpen(false); goHome(undefined, "tools"); })}><LayoutGrid /></TabButton>

            {/* raised search button */}
            <div className="flex justify-center">
              <button type="button" aria-label="Search tools" onClick={() => tap("search", () => { setPinsOpen(false); setPaletteOpen(true); })}
                className="group relative -mt-9 grid size-[60px] place-items-center rounded-full text-white active:scale-90 transition">
                <span aria-hidden="true" className="animate-ping-soft absolute inset-1 rounded-full bg-violet-500/40" />
                <span aria-hidden="true" className="absolute -inset-1.5 rounded-full bg-bg" />
                <span aria-hidden="true" className="text-shimmer absolute inset-0 rounded-full bg-gradient-to-r from-indigo-500 via-fuchsia-500 to-indigo-500 shadow-lg shadow-fuchsia-500/40" />
                <span aria-hidden="true" className="absolute inset-[3px] rounded-full bg-gradient-to-br from-indigo-500 to-violet-600" />
                <Search key={bump.tab === "search" ? bump.n : 0} className={cx("relative size-6", bump.tab === "search" && "animate-tap")} strokeWidth={2.4} />
              </button>
            </div>

            <TabButton label="Pinned" active={active === "pins"} bump={bump} id="pins"
              onClick={() => tap("pins", () => setPinsOpen(!pinsOpen))}><Star className={active === "pins" ? "fill-amber-400 text-amber-400" : ""} /></TabButton>
            <TabButton label="Menu" active={active === "menu"} bump={bump} id="menu"
              onClick={() => tap("menu", () => { setPinsOpen(false); window.dispatchEvent(new Event("dt-open-menu")); })}><Menu /></TabButton>
          </div>
        </div>
      </nav>
      {pinsOpen && <PinsSheet onClose={() => setPinsOpen(false)} />}
    </>
  );
}

function TabButton({ label, active, onClick, children, id, bump }: { label: string; active: boolean; onClick: () => void; children: ReactNode; id: string; bump: { tab: string; n: number } }) {
  return (
    <button type="button" onClick={onClick} aria-current={active ? "page" : undefined}
      className="relative flex h-full flex-col items-center justify-center gap-1 transition active:scale-90">
      <span key={bump.tab === id ? bump.n : 0}
        className={cx("grid place-items-center transition-colors duration-300 [&_svg]:size-[22px]",
          bump.tab === id && "animate-tap",
          active ? "text-indigo-600 dark:text-indigo-300" : "text-faint")}>
        {children}
      </span>
      <span className={cx("text-[10.5px] font-semibold tracking-wide transition-colors duration-300", active ? "text-ink" : "text-faint")}>{label}</span>
      <span aria-hidden="true" className={cx("absolute bottom-1.5 h-1 rounded-full bg-gradient-to-r from-indigo-500 to-fuchsia-500 transition-all duration-500",
        active ? "w-4 opacity-100" : "w-0 opacity-0")} />
    </button>
  );
}

/** Bottom sheet with pinned and recent tools. */
function PinsSheet({ onClose }: { onClose: () => void }) {
  const { pins, recent, openTool } = useApp();
  const recentOnly = recent.filter((id) => !pins.includes(id)).slice(0, 5);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [onClose]);

  const row = (id: string, i: number) => {
    const t = toolById[id];
    return (
      <button key={id} type="button" onClick={() => { onClose(); openTool(id); }} style={{ animationDelay: `${i * 35}ms` }}
        className="animate-rise flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition hover:bg-sunk active:scale-[.98]">
        <ToolIcon tool={t} size="sm" />
        <span className="min-w-0 flex-1"><b className="block truncate text-[14.5px] font-semibold">{t.name}</b><small className="block text-[12px] text-muted">{catById[t.cat].name}</small></span>
      </button>
    );
  };

  return createPortal(
    <div className="fixed inset-0 z-30 md:hidden" role="dialog" aria-modal="true" aria-label="Pinned tools">
      <div className="animate-fade absolute inset-0 bg-slate-900/30 backdrop-blur-[2px]" onClick={onClose} />
      <div className="animate-sheet absolute inset-x-3 bottom-[calc(max(10px,env(safe-area-inset-bottom))+80px)] mx-auto max-h-[60vh] max-w-md overflow-y-auto rounded-[26px] border border-line bg-surface p-2 shadow-2xl">
        <div className="flex items-center justify-between px-3 pb-1 pt-2">
          <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wider text-faint"><Star className="size-3.5 fill-amber-400 text-amber-400" />Pinned</span>
          <button type="button" aria-label="Close" onClick={onClose} className="grid size-8 place-items-center rounded-lg text-faint hover:bg-sunk hover:text-ink"><X className="size-4" /></button>
        </div>
        {pins.length ? pins.map(row) : <p className="px-3 pb-3 text-[14px] text-muted">No pinned tools yet. Tap the star on any tool to keep it here.</p>}
        {recentOnly.length > 0 && (
          <>
            <p className="mt-2 inline-flex items-center gap-1.5 px-3 pb-1 pt-2 text-[12px] font-semibold uppercase tracking-wider text-faint"><Clock className="size-3.5" />Recent</p>
            {recentOnly.map((id, i) => row(id, i + pins.length))}
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
