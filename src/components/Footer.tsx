import { useRef } from "react";
import { ArrowUp, Lock, Sparkles, WifiOff } from "lucide-react";
import { useApp } from "../core/app";
import { CATS } from "../core/cats";
import { TOOLS } from "../core/registry";
import { useMotion, useReveal, type MotionPref } from "../lib/motion";
import { Kbd } from "./Header";
import { Logo } from "./Logo";
import { ThemeToggle } from "./ThemeToggle";
import { cx } from "./ui";

/** Animations: Auto (follow the system) / On / Off. */
function MotionSwitch() {
  const { pref, set, systemReduces } = useMotion();
  const tip = { auto: systemReduces ? "Auto: off, because your system has animation effects turned off" : "Auto: follows your system setting", on: "Always animate", off: "No animations" };
  return (
    <div role="group" aria-label="Animations" className="flex items-center rounded-xl border border-line bg-surface p-0.5 shadow-sm">
      <Sparkles className="mx-1.5 size-3.5 text-muted" aria-hidden="true" />
      {(["auto", "on", "off"] as MotionPref[]).map((p) => (
        <button key={p} type="button" aria-pressed={pref === p} title={tip[p]} onClick={() => set(p)}
          className={cx("rounded-lg px-2 py-1 text-[12px] font-semibold capitalize transition",
            pref === p ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900" : "text-muted hover:text-ink")}>
          {p}
        </button>
      ))}
    </div>
  );
}

/** Site footer: brand, every tool grouped by category, shortcuts, and a big wordmark lit by the pointer. */
export function Footer() {
  const { goHome, openTool } = useApp();
  const root = useRef<HTMLElement>(null);
  useReveal(root);

  return (
    <footer ref={root} className="relative isolate mt-10 overflow-clip pb-[calc(env(safe-area-inset-bottom)+88px)] md:pb-0 border-t border-line bg-surface/40 dark:bg-surface/20">
      {/* glowing line along the top edge */}
      <div aria-hidden="true" className="text-shimmer absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-fuchsia-500 to-transparent" />
      <div aria-hidden="true" className="absolute left-1/2 top-0 -z-10 h-64 w-[900px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-gradient-to-r from-indigo-500/20 via-fuchsia-500/20 to-sky-500/20 blur-3xl" />

      <div className="mx-auto max-w-7xl px-4 pt-16 sm:px-6 lg:px-8">
        <div className="grid gap-12 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,3.4fr)]">
          {/* brand */}
          <div className="reveal">
            <a href="#" onClick={(e) => { e.preventDefault(); goHome(); }} className="inline-flex items-center gap-3 text-[20px] font-extrabold tracking-tight">
              <Logo size={38} />TabkitTool
            </a>
            <p className="mt-4 max-w-sm text-[14.5px] leading-relaxed text-muted">
              {TOOLS.length} developer tools for payments, APIs and security work. Everything runs in your browser, so the keys and data you paste never leave this device.
            </p>

            <div className="mt-6 flex flex-wrap gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 text-[12.5px] font-medium text-muted">
                <span className="relative flex size-1.5">
                  <span className="animate-ping-soft absolute inset-0 rounded-full bg-emerald-500" />
                  <span className="relative size-1.5 rounded-full bg-emerald-500" />
                </span>
                Running locally
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 text-[12.5px] font-medium text-muted"><WifiOff className="size-3.5" />Works offline</span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 text-[12.5px] font-medium text-muted"><Lock className="size-3.5" />Private by default</span>
            </div>
          </div>

          {/* every tool, by category */}
          <nav aria-label="All tools" className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3 xl:grid-cols-6">
            {CATS.map((c, i) => {
              const list = TOOLS.filter((t) => t.cat === c.id);
              return (
                <div key={c.id} className="reveal" style={{ "--d": i + 1 } as React.CSSProperties}>
                  <button type="button" onClick={() => goHome(c.id)}
                    className="group inline-flex items-center gap-2 text-[12.5px] font-bold uppercase tracking-wider text-ink">
                    <span className={cx("size-2 rounded-full transition group-hover:scale-150", c.dot)} />
                    {c.name}
                  </button>
                  <ul className="mt-4 space-y-2.5">
                    {list.map((t) => (
                      <li key={t.id}>
                        <a href={"#" + t.id} onClick={(e) => { e.preventDefault(); openTool(t.id); }}
                          className="group inline-flex items-center text-[13.5px] text-muted transition hover:text-ink">
                          <span className={cx("h-px w-0 transition-all duration-300 group-hover:mr-1.5 group-hover:w-3", c.dot)} />
                          {t.name}
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </nav>
        </div>

        {/* bottom bar */}
        <div className="mt-14 flex flex-wrap items-center justify-between gap-4 border-t border-line py-6 text-[13px] text-muted">
          <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
            © {new Date().getFullYear()} TabkitTool
            <span className="text-faint">·</span>
            Developed by
            <span className="group relative inline-flex items-center gap-1.5 rounded-full border border-line bg-surface py-0.5 pl-1 pr-3 shadow-sm transition hover:-translate-y-px hover:shadow-md">
              <span className="grid size-6 place-items-center rounded-full bg-gradient-to-br from-indigo-500 via-violet-500 to-fuchsia-500 text-[10px] font-bold text-white ring-2 ring-surface">SP</span>
              <b className="text-shimmer bg-gradient-to-r from-indigo-600 via-fuchsia-500 to-indigo-600 bg-clip-text text-[13.5px] font-bold text-transparent dark:from-indigo-400 dark:via-fuchsia-400 dark:to-indigo-400">Sothy Phireak</b>
            </span>
          </span>
          <span className="flex items-center gap-2">
            <span className="hidden items-center gap-1.5 sm:flex">Press <Kbd>/</Kbd> to search</span>
            <MotionSwitch />
            <ThemeToggle iconSize={16} className="ml-1 size-9 rounded-xl border border-line bg-surface hover:border-line-strong" />
            <button type="button" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })} aria-label="Back to top"
              className="group grid size-9 place-items-center rounded-xl bg-slate-900 text-white shadow-md transition hover:-translate-y-0.5 hover:shadow-lg dark:bg-white dark:text-slate-900">
              <ArrowUp className="size-4 transition group-hover:-translate-y-0.5" />
            </button>
          </span>
        </div>
      </div>

      {/* giant wordmark: outlined, filled with colour where the pointer is */}
      <div aria-hidden="true" className="wordmark relative select-none px-2 text-center"
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          e.currentTarget.style.setProperty("--x", `${e.clientX - r.left}px`);
          e.currentTarget.style.setProperty("--y", `${e.clientY - r.top}px`);
        }}>
        <span className="wordmark-line">TabkitTool</span>
        <span className="wordmark-fill text-shimmer bg-gradient-to-r from-indigo-500 via-fuchsia-500 to-sky-500 dark:from-indigo-400 dark:via-fuchsia-400 dark:to-sky-400">TabkitTool</span>
      </div>
    </footer>
  );
}
