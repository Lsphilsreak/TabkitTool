import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, ChevronDown, ClipboardPaste, Command, History as HistoryIcon, Home as HomeIcon, Info, Keyboard, LayoutGrid, Menu, Search, X } from "lucide-react";
import { isToolRoute, useApp } from "../core/app";
import { useHistoryStatus } from "../lib/history";
import { CATS } from "../core/cats";
import { TOOLS } from "../core/registry";
import { isMac } from "../lib/browser";
import { Kbd } from "./Header";
import { Logo } from "./Logo";
import { ThemeToggle } from "./ThemeToggle";
import { ToolIcon } from "./ToolIcon";
import { cx } from "./ui";

type MenuId = "tools" | "keys";

const MOD = isMac ? "⌘" : "Ctrl";
const SHORTCUTS: { keys: string[]; text: string }[] = [
  { keys: [MOD, "K"], text: "Search all tools" },
  { keys: ["/"], text: "Search all tools" },
  { keys: ["↵"], text: "Open the suggested tool (home page)" },
  { keys: [MOD, "↵"], text: "Open it with multi-line text" },
  { keys: ["Esc"], text: "Close menus and search" },
];

/** Closes the open menu on Escape, a click outside `ref`, or navigation. */
function useDismiss(open: boolean, close: () => void, ref: React.RefObject<HTMLElement | null>) {
  const { route, nonce } = useApp();
  useEffect(() => { close(); }, [route, nonce]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) close(); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", down); document.removeEventListener("keydown", key); };
  }, [open, close, ref]);
}

/* ---------- desktop ---------- */

/** Centre menu bar: Home, Tools (mega menu), Shortcuts, About, with a highlight that slides to the hovered item. */
export function NavBar() {
  const { route: r, goHome, openTool, setPaletteOpen } = useApp();
  const route = isToolRoute(r) ? r : "";
  const home = !r;
  const [menu, setMenu] = useState<MenuId | null>(null);
  const [pill, setPill] = useState<{ left: number; width: number } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const openedAt = useRef(0);
  const close = () => setMenu(null);
  const show = (id: MenuId) => { openedAt.current = Date.now(); setMenu(id); };
  // A click right after hover opened the menu keeps it open instead of closing it again.
  const toggle = (id: MenuId) => (menu === id && Date.now() - openedAt.current > 500 ? close() : show(id));
  useDismiss(menu !== null, close, root);

  // Hover intent: open after a short pause, close after leaving for a moment.
  const hoverOpen = (id: MenuId) => { clearTimeout(timer.current); timer.current = setTimeout(() => { if (menu !== id) show(id); }, menu ? 0 : 120); };
  const hoverClose = () => { clearTimeout(timer.current); timer.current = setTimeout(close, 220); };
  useEffect(() => () => clearTimeout(timer.current), []);

  const track = (e: React.MouseEvent<HTMLElement>) => setPill({ left: e.currentTarget.offsetLeft, width: e.currentTarget.offsetWidth });

  const item = "relative z-10 inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[13.5px] font-semibold transition-colors";
  const idle = "text-muted hover:text-ink";

  return (
    <div ref={root} className="relative hidden md:block" onMouseLeave={hoverClose} onMouseEnter={() => clearTimeout(timer.current)}>
      <nav aria-label="Main" className="relative flex items-center rounded-full border border-line bg-surface/60 p-1 shadow-sm shadow-slate-900/[.03] backdrop-blur"
        onMouseLeave={() => setPill(null)}>
        {/* sliding hover highlight */}
        <span aria-hidden="true" className="absolute inset-y-1 rounded-full bg-sunk ring-1 ring-line transition-all duration-300 ease-[cubic-bezier(.34,1.3,.64,1)]"
          style={{ left: pill?.left ?? 0, width: pill?.width ?? 0, opacity: pill ? 1 : 0 }} />

        <button type="button" onMouseEnter={(e) => { track(e); hoverClose(); }} onClick={() => goHome()}
          className={cx(item, home ? "text-ink" : idle)}>
          <HomeIcon className="size-4" />Home
          {home && <ActiveDot />}
        </button>

        <button type="button" aria-haspopup="true" aria-expanded={menu === "tools"}
          onMouseEnter={(e) => { track(e); hoverOpen("tools"); }}
          onClick={() => toggle("tools")}
          className={cx(item, route || menu === "tools" ? "text-ink" : idle)}>
          <LayoutGrid className="size-4" />Tools
          <ChevronDown className={cx("size-3.5 transition-transform duration-300", menu === "tools" && "rotate-180")} />
          {route && <ActiveDot />}
        </button>

        <button type="button" aria-haspopup="true" aria-expanded={menu === "keys"}
          onMouseEnter={(e) => { track(e); hoverOpen("keys"); }}
          onClick={() => toggle("keys")}
          className={cx(item, menu === "keys" ? "text-ink" : idle)}>
          <Keyboard className="size-4" />Shortcuts
          <ChevronDown className={cx("size-3.5 transition-transform duration-300", menu === "keys" && "rotate-180")} />
        </button>

        <button type="button" onMouseEnter={(e) => { track(e); hoverClose(); }} onClick={() => goHome(undefined, "about")}
          className={cx(item, idle)}>
          <Info className="size-4" />About
        </button>
      </nav>

      {menu === "tools" && (
        <div className="fixed inset-x-0 top-16 z-30 px-4 pt-2 sm:px-6 lg:px-8" onMouseEnter={() => clearTimeout(timer.current)}>
          <div role="menu" className="animate-drop mx-auto max-w-7xl overflow-hidden rounded-3xl border border-line bg-surface shadow-2xl shadow-slate-900/15 dark:shadow-black/50">
            <div className="grid max-h-[calc(100vh-10rem)] grid-cols-3 gap-2 overflow-y-auto p-4 xl:grid-cols-6">
              {CATS.map((c, ci) => {
                const Icon = c.icon;
                return (
                  <div key={c.id} className="animate-rise min-w-0" style={{ animationDelay: `${ci * 40}ms` }}>
                    <button type="button" onClick={() => { close(); goHome(c.id); }}
                      className="group mb-1 flex w-full items-center gap-2.5 rounded-xl p-2 text-left transition hover:bg-sunk">
                      <span className={cx("grid size-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br text-white shadow-md transition group-hover:scale-110 group-hover:-rotate-6", c.tile)}>
                        <Icon className="size-[18px]" />
                      </span>
                      <span className="min-w-0">
                        <b className="block truncate text-[13.5px] font-bold">{c.name}</b>
                        <small className={cx("block text-[11.5px] font-semibold", c.text)}>{TOOLS.filter((t) => t.cat === c.id).length} tools</small>
                      </span>
                    </button>
                    <ul>
                      {TOOLS.filter((t) => t.cat === c.id).map((t) => (
                        <li key={t.id}>
                          <a href={"#" + t.id} role="menuitem" onClick={(e) => { e.preventDefault(); close(); openTool(t.id); }}
                            className={cx("group flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-[13px] transition hover:bg-sunk",
                              route === t.id ? "bg-sunk font-semibold text-ink" : "text-muted hover:text-ink")}>
                            <span className="transition group-hover:scale-110"><ToolIcon tool={t} size="sm" /></span>
                            <span className="truncate">{t.name}</span>
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
            <div className="flex items-center justify-between gap-4 border-t border-line bg-sunk/60 px-6 py-3 text-[13px] text-muted">
              <span className="inline-flex items-center gap-2"><ClipboardPaste className="size-4 text-violet-500" />Tip: paste any value on the home page and the right tool is picked for you.</span>
              <button type="button" onClick={() => { close(); setPaletteOpen(true); }}
                className="group inline-flex items-center gap-2 font-semibold text-ink">
                Search all tools <Kbd>{MOD}</Kbd><Kbd>K</Kbd>
                <ArrowRight className="size-4 transition group-hover:translate-x-0.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {menu === "keys" && (
        <div role="menu" onMouseEnter={() => clearTimeout(timer.current)}
          className="animate-drop absolute left-1/2 top-[calc(100%+10px)] z-30 w-80 -translate-x-1/2 rounded-2xl border border-line bg-surface p-2 shadow-2xl shadow-slate-900/15 dark:shadow-black/50">
          <p className="px-3 pb-1 pt-2 text-[11.5px] font-semibold uppercase tracking-wider text-faint">Keyboard shortcuts</p>
          {SHORTCUTS.map((s, i) => (
            <div key={i} className="animate-rise flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-[13.5px] hover:bg-sunk" style={{ animationDelay: `${i * 35}ms` }}>
              <span className="text-muted">{s.text}</span>
              <span className="flex shrink-0 gap-1">{s.keys.map((k) => <Kbd key={k}>{k}</Kbd>)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ActiveDot() {
  return <span aria-hidden="true" className="absolute -bottom-1 left-1/2 h-[3px] w-5 -translate-x-1/2 rounded-full bg-gradient-to-r from-indigo-500 via-violet-500 to-fuchsia-500" />;
}

/* ---------- mobile ---------- */

/** Menu button for small screens; opens a drawer from the right. */
export function MobileMenu() {
  const { route, nonce, goHome, openTool, setPaletteOpen } = useApp();
  const historyOn = useHistoryStatus() !== "off";
  const [open, setOpen] = useState(false);
  const [cat, setCat] = useState<string | null>(null);

  useEffect(() => { setOpen(false); }, [route, nonce]);
  // The bottom tab bar's Menu button opens this drawer too.
  useEffect(() => {
    const on = () => setOpen(true);
    window.addEventListener("dt-open-menu", on);
    return () => window.removeEventListener("dt-open-menu", on);
  }, []);
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("dt-menu-state", { detail: open }));
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    const html = document.documentElement;
    const prev = html.style.overflow;
    html.style.overflow = "hidden";
    document.addEventListener("keydown", key);
    return () => { html.style.overflow = prev; document.removeEventListener("keydown", key); };
  }, [open]);

  const go = (fn: () => void) => { setOpen(false); fn(); };

  return (
    <>
      <button type="button" aria-label="Open menu" aria-expanded={open} onClick={() => setOpen(true)}
        className="grid size-10 place-items-center rounded-xl text-muted transition hover:bg-sunk hover:text-ink active:scale-90 md:hidden">
        <Menu className="size-5" />
      </button>
      {open && createPortal(
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="animate-fade absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={() => setOpen(false)} />
          <div className="animate-slide-in absolute inset-y-0 right-0 flex w-[min(88vw,380px)] flex-col border-l border-line bg-surface shadow-2xl">
            <div className="flex h-16 items-center justify-between border-b border-line px-4">
              <span className="flex items-center gap-2.5 text-[17px] font-bold tracking-tight"><Logo size={28} />TabkitTool</span>
              <button type="button" aria-label="Close menu" onClick={() => setOpen(false)}
                className="grid size-10 place-items-center rounded-xl text-muted transition hover:bg-sunk hover:rotate-90 hover:text-ink">
                <X className="size-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3">
              <MobileLink icon={<HomeIcon className="size-[18px]" />} active={!route} delay={0} onClick={() => go(() => goHome())}>Home</MobileLink>
              <MobileLink icon={<Search className="size-[18px]" />} delay={1} onClick={() => go(() => setPaletteOpen(true))}>Search tools</MobileLink>
              {historyOn && <MobileLink icon={<HistoryIcon className="size-[18px]" />} active={route === "history"} delay={2} onClick={() => go(() => { location.hash = "history"; })}>History</MobileLink>}
              <MobileLink icon={<Info className="size-[18px]" />} delay={3} onClick={() => go(() => goHome(undefined, "about"))}>About</MobileLink>

              <p className="mt-5 px-3 pb-2 text-[11.5px] font-semibold uppercase tracking-wider text-faint">Tools</p>
              {CATS.map((c, i) => {
                const Icon = c.icon;
                const list = TOOLS.filter((t) => t.cat === c.id);
                const isOpen = cat === c.id;
                return (
                  <div key={c.id} className="animate-rise" style={{ animationDelay: `${(i + 3) * 40}ms` }}>
                    <button type="button" aria-expanded={isOpen} onClick={() => setCat(isOpen ? null : c.id)}
                      className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-sunk">
                      <span className={cx("grid size-8 place-items-center rounded-lg bg-gradient-to-br text-white shadow-sm", c.tile)}><Icon className="size-4" /></span>
                      <span className="flex-1 text-[15px] font-semibold">{c.name}</span>
                      <span className="rounded-full bg-sunk px-2 text-[11.5px] font-semibold tabular-nums text-muted">{list.length}</span>
                      <ChevronDown className={cx("size-4 text-faint transition-transform duration-300", isOpen && "rotate-180")} />
                    </button>
                    <div className={cx("grid transition-all duration-300 ease-out", isOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")}>
                      <ul className="overflow-hidden pl-7">
                        {list.map((t) => (
                          <li key={t.id}>
                            <a href={"#" + t.id} onClick={(e) => { e.preventDefault(); go(() => openTool(t.id)); }}
                              className={cx("flex items-center gap-2.5 rounded-lg px-3 py-2 text-[14px] transition hover:bg-sunk",
                                route === t.id ? "font-semibold text-ink" : "text-muted")}>
                              <ToolIcon tool={t} size="sm" />{t.name}
                            </a>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between border-t border-line px-4 py-3 text-[13px] text-muted">
              <span className="inline-flex items-center gap-1.5"><Command className="size-3.5" />{TOOLS.length} tools, all offline</span>
              <ThemeToggle className="size-10 rounded-xl border border-line" />
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}

function MobileLink({ icon, active, delay, onClick, children }: { icon: ReactNode; active?: boolean; delay: number; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} style={{ animationDelay: `${delay * 40}ms` }}
      className={cx("animate-rise flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-[15.5px] font-semibold transition hover:bg-sunk",
        active ? "bg-sunk text-ink" : "text-ink/80")}>
      <span className={cx("grid size-8 place-items-center rounded-lg", active ? "bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-md" : "bg-sunk text-muted")}>{icon}</span>
      {children}
    </button>
  );
}
