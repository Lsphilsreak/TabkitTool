import { Component, useRef, useState, type CSSProperties, type ErrorInfo, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Check, ChevronRight, Link2, Lock, LockKeyhole, Star, WifiOff } from "lucide-react";
import { useApp } from "../core/app";
import { catById } from "../core/cats";
import { TOOLS, toolById } from "../core/registry";
import type { ToolDef } from "../core/types";
import { ToolIcon } from "../components/ToolIcon";
import { cx } from "../components/ui";
import { copyText, toast } from "../lib/browser";
import { RecordContext, useHistory } from "../lib/history";

class ToolBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error(error, info); }
  render() {
    if (this.state.error) {
      return (
        <div data-tool-error className="rounded-2xl border border-red-200 bg-red-50 p-5 font-semibold text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
          This tool failed to load: {this.state.error.message}
        </div>
      );
    }
    return this.props.children;
  }
}

const vars = (v: Record<string, string>) => v as CSSProperties;

function NeighbourCard({ tool, dir }: { tool: ToolDef; dir: "prev" | "next" }) {
  const { openTool } = useApp();
  const cat = catById[tool.cat];
  return (
    <a href={"#" + tool.id} onClick={(e) => { e.preventDefault(); openTool(tool.id); }} style={vars({ "--glow": cat.glow })}
      className={cx("spot group flex min-w-0 items-center gap-4 rounded-2xl border border-line bg-surface p-4 transition duration-300 hover:-translate-y-1 hover:shadow-xl hover:shadow-slate-900/[.07] dark:hover:shadow-black/40",
        dir === "next" && "flex-row-reverse text-right")}
      onPointerMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        e.currentTarget.style.setProperty("--x", `${e.clientX - r.left}px`);
        e.currentTarget.style.setProperty("--y", `${e.clientY - r.top}px`);
      }}>
      <span className="grid size-9 shrink-0 place-items-center rounded-full border border-line text-muted transition group-hover:border-transparent group-hover:bg-ink group-hover:text-bg">
        {dir === "prev" ? <ArrowLeft className="size-4 transition group-hover:-translate-x-0.5" /> : <ArrowRight className="size-4 transition group-hover:translate-x-0.5" />}
      </span>
      <span className="min-w-0 flex-1">
        <small className="block text-[12px] font-semibold uppercase tracking-wider text-faint">{dir === "prev" ? "Previous" : "Next"}</small>
        <b className="block truncate text-[15px] font-semibold">{tool.name}</b>
      </span>
      <span className="hidden sm:block"><ToolIcon tool={tool} /></span>
    </a>
  );
}

export function ToolPage({ id }: { id: string }) {
  const { goHome, isPinned, togglePin, takeInput, openTool } = useApp();
  const [input] = useState(takeInput);
  const lastInput = useRef(0);
  const [record] = useState(() => ({ tool: id, handedOver: input != null, lastInput }));
  const touched = () => { lastInput.current = Date.now(); };
  const h = useHistory();
  const saving = h.status === "ready" && !h.settings.paused;
  const [linked, setLinked] = useState(false);
  const tool = toolById[id];
  const cat = catById[tool.cat];
  const CatIcon = cat.icon;
  const pinned = isPinned(id);
  const related = TOOLS.filter((t) => t.cat === tool.cat && t.id !== id);
  const index = TOOLS.indexOf(tool);
  const prev = TOOLS[(index - 1 + TOOLS.length) % TOOLS.length];
  const next = TOOLS[(index + 1) % TOOLS.length];
  const Body = tool.component;
  const Icon = tool.icon;

  const copyLink = async () => {
    if (await copyText(location.href)) { setLinked(true); toast("Link copied"); setTimeout(() => setLinked(false), 1400); }
  };

  return (
    <div style={vars({ "--glow": cat.glow })}>
      {/* header band in the category colour */}
      <section className="tool-hero relative isolate overflow-clip border-b border-line">
        <div aria-hidden="true" className="animate-drift absolute -left-32 -top-40 -z-10 size-[520px] rounded-full opacity-60 blur-3xl dark:opacity-40"
          style={{ background: "radial-gradient(circle, color-mix(in srgb, var(--glow) 35%, transparent), transparent 65%)" }} />
        <div aria-hidden="true" className="absolute -right-24 top-0 -z-10 size-[380px] rounded-full opacity-40 blur-3xl dark:opacity-25"
          style={{ background: "radial-gradient(circle, color-mix(in srgb, var(--color-indigo-500) 30%, transparent), transparent 65%)" }} />
        {/* big faint tool icon */}
        <Icon aria-hidden="true" strokeWidth={1} className="pointer-events-none absolute -right-6 -top-6 -z-10 size-64 rotate-12 opacity-[.06] sm:size-80" style={{ color: "var(--glow)" }} />

        <div className="mx-auto max-w-7xl px-4 pb-8 pt-5 sm:px-6 lg:px-8">
          <nav aria-label="Breadcrumb" className="animate-rise flex flex-wrap items-center gap-1 text-[13px] text-muted">
            <a href="#" onClick={(e) => { e.preventDefault(); goHome(); }}
              className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface/70 px-2.5 py-1 font-medium backdrop-blur transition hover:border-line-strong hover:text-ink">
              <ArrowLeft className="size-3.5" />All tools
            </a>
            <ChevronRight className="size-3.5 text-faint" />
            <a href="#" onClick={(e) => { e.preventDefault(); goHome(tool.cat); }}
              className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface/70 px-2.5 py-1 font-medium backdrop-blur transition hover:border-line-strong hover:text-ink">
              <span className={cx("size-2 rounded-full", cat.dot)} />{cat.name}
            </a>
            <ChevronRight className="size-3.5 text-faint" />
            <span className="truncate px-1 font-semibold text-ink">{tool.name}</span>
          </nav>

          <div className="mt-6 flex flex-wrap items-center gap-5 sm:gap-6">
            <div className="animate-rise relative" style={{ animationDelay: ".05s" }}>
              <span aria-hidden="true" className={cx("animate-ping-soft absolute inset-0 rounded-[20px] bg-gradient-to-br sm:rounded-[26px]", cat.tile)} />
              <span className={cx("animate-float relative grid size-16 place-items-center rounded-[20px] bg-gradient-to-br sm:size-[76px] sm:rounded-[26px] text-white shadow-xl ring-1 ring-inset ring-white/25", cat.tile)}
                style={vars({ "--dur": "6s" })}>
                <Icon className="size-8 sm:size-9" strokeWidth={1.9} aria-hidden="true" />
              </span>
            </div>
            <div className="animate-rise min-w-[240px] flex-1" style={{ animationDelay: ".1s" }}>
              <span className={cx("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12px] font-semibold ring-1 ring-inset", cat.soft)}>
                <CatIcon className="size-3.5" />{cat.name}
              </span>
              <h1 className="mt-2 text-[clamp(28px,3.6vw,42px)] font-extrabold leading-[1.05] tracking-[-0.04em]">{tool.name}</h1>
              <p className="mt-2 max-w-2xl text-[15.5px] leading-relaxed text-muted text-pretty">{tool.desc}</p>
            </div>
            <div className="animate-rise flex items-center gap-2" style={{ animationDelay: ".15s" }}>
              <button type="button" onClick={copyLink} title="Copy a link to this tool"
                className="inline-flex h-10 items-center gap-2 rounded-xl border border-line bg-surface/80 px-3.5 text-[14px] font-semibold shadow-sm backdrop-blur transition hover:-translate-y-px hover:border-line-strong hover:shadow-md">
                {linked ? <Check className="size-4 text-emerald-500" /> : <Link2 className="size-4 text-muted" />}<span className="hidden sm:inline">{linked ? "Copied" : "Copy link"}</span>
              </button>
              <button type="button" aria-pressed={pinned} onClick={() => togglePin(id)}
                className={cx("inline-flex h-10 items-center gap-2 rounded-xl border px-4 text-[14px] font-semibold shadow-sm transition hover:-translate-y-px hover:shadow-md",
                  pinned ? "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300" : "border-line bg-surface/80 backdrop-blur hover:border-line-strong")}>
                <Star className={cx("size-4 transition", pinned ? "scale-110 fill-amber-400 text-amber-400" : "text-muted")} />
                {pinned ? "Pinned" : "Pin"}
              </button>
            </div>
          </div>

          <div className="animate-rise mt-5 flex flex-wrap gap-2 text-[12.5px] text-muted" style={{ animationDelay: ".2s" }}>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-surface/70 px-2.5 py-1 ring-1 ring-inset ring-line backdrop-blur"><WifiOff className="size-3.5" />Works offline</span>
            {saving
              ? <a href="#history" title="Inputs are encrypted in this browser before they're synced" className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-2.5 py-1 font-medium text-indigo-700 ring-1 ring-inset ring-indigo-200 transition hover:bg-indigo-100 dark:bg-indigo-500/10 dark:text-indigo-300 dark:ring-indigo-500/30"><LockKeyhole className="size-3.5" />Saving to your encrypted history</a>
              : <span className="inline-flex items-center gap-1.5 rounded-full bg-surface/70 px-2.5 py-1 ring-1 ring-inset ring-line backdrop-blur"><Lock className="size-3.5" />Nothing is uploaded</span>}
            <span className="inline-flex items-center gap-1.5 rounded-full bg-surface/70 px-2.5 py-1 tabular-nums ring-1 ring-inset ring-line backdrop-blur">Tool {index + 1} of {TOOLS.length}</span>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-4 pb-20 pt-8 sm:px-6 lg:px-8">
        <div className="animate-rise" style={{ animationDelay: ".18s" }}>
          <ToolBoundary>
            <RecordContext.Provider value={record}>
              {/* History saves only what the user typed, pasted, dropped or opened here. */}
              <div onInputCapture={touched} onChangeCapture={touched} onPasteCapture={touched} onDropCapture={touched}>
                <Body input={input} />
              </div>
            </RecordContext.Provider>
          </ToolBoundary>
        </div>

        {related.length > 0 && (
          <div className="mt-16">
            <div className="mb-5 flex items-center gap-3">
              <span className={cx("grid size-8 place-items-center rounded-xl bg-gradient-to-br text-white shadow-md", cat.tile)}><CatIcon className="size-4" /></span>
              <h2 className="text-[18px] font-bold tracking-tight">More in {cat.name}</h2>
              <span className="h-px flex-1" style={{ background: "linear-gradient(90deg, color-mix(in srgb, var(--glow) 45%, transparent), transparent)" }} />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 [&>*]:min-w-0">
              {related.map((t) => (
                <a key={t.id} href={"#" + t.id} onClick={(e) => { e.preventDefault(); openTool(t.id); }}
                  onPointerMove={(e) => {
                    const r = e.currentTarget.getBoundingClientRect();
                    e.currentTarget.style.setProperty("--x", `${e.clientX - r.left}px`);
                    e.currentTarget.style.setProperty("--y", `${e.clientY - r.top}px`);
                  }}
                  className="spot group flex min-w-0 items-center gap-3 rounded-2xl border border-line bg-surface p-3.5 transition duration-300 hover:-translate-y-1 hover:shadow-xl hover:shadow-slate-900/[.07] dark:hover:shadow-black/40">
                  <span className="transition duration-300 group-hover:-rotate-6 group-hover:scale-110"><ToolIcon tool={t} size="sm" /></span>
                  <span className="min-w-0 flex-1"><b className="block truncate text-[14px] font-semibold">{t.name}</b><small className="block truncate text-[12.5px] text-muted">{t.desc}</small></span>
                  <ArrowRight className={cx("size-4 shrink-0 -translate-x-1 opacity-0 transition group-hover:translate-x-0 group-hover:opacity-100", cat.text)} />
                </a>
              ))}
            </div>
          </div>
        )}

        <div className="mt-10 grid gap-3 border-t border-line pt-8 sm:grid-cols-2">
          <NeighbourCard tool={prev} dir="prev" />
          <NeighbourCard tool={next} dir="next" />
        </div>
      </div>
    </div>
  );
}
