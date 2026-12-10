import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Clock, CornerDownLeft, Search, ShieldCheck, Sparkles, Star, WifiOff, X } from "lucide-react";
import { useApp } from "../core/app";
import { CATS, catById } from "../core/cats";
import { TOOLS, detect, search, toolById, type Match } from "../core/registry";
import type { CatId, ToolDef } from "../core/types";
import { ToolIcon } from "../components/ToolIcon";
import { Kbd } from "../components/Header";
import { cx } from "../components/ui";
import { plural } from "../lib/bytes";

const SAMPLE_ORDER = ["json-formatter", "jwt-decoder", "khqr-decoder", "unix-timestamp", "pem-inspector", "url-encode", "base64-image", "uuid-generator", "rsa-encrypt"];

/** A short single line with no confident detection is treated as a search query. */
function classify(text: string, matches: Match[]): "empty" | "query" | "data" {
  const t = text.trim();
  if (!t) return "empty";
  if (matches.some((m) => m.score >= 0.6)) return "data";
  if (!t.includes("\n") && t.length <= 40) return "query";
  return "data";
}

function TileStar({ tool }: { tool: ToolDef }) {
  const { isPinned, togglePin } = useApp();
  const on = isPinned(tool.id);
  return (
    <button type="button" aria-pressed={on} aria-label={(on ? "Unpin " : "Pin ") + tool.name} title={on ? "Unpin" : "Pin"}
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); togglePin(tool.id); }}
      className={cx("absolute right-3 top-3 grid size-8 place-items-center rounded-lg transition hover:bg-sunk",
        on ? "opacity-100" : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100")}>
      <Star className={cx("size-[17px]", on ? "fill-amber-400 text-amber-400" : "text-faint")} />
    </button>
  );
}

function Tile({ tool }: { tool: ToolDef }) {
  const cat = catById[tool.cat];
  return (
    <div className="group relative">
      <a href={"#" + tool.id} data-tool-link={tool.id}
        className="flex h-full flex-row items-start gap-4 rounded-2xl border border-line bg-surface p-4 shadow-sm sm:flex-col sm:p-5 shadow-slate-900/[.03] transition duration-200 hover:-translate-y-0.5 hover:border-line-strong hover:shadow-xl hover:shadow-slate-900/[.07] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-500/25 dark:hover:shadow-black/40">
        <ToolIcon tool={tool} />
        <span className="flex-1 pr-8 sm:pr-0">
          <b className="block text-[15.5px] font-semibold tracking-tight">{tool.name}</b>
          <small className="mt-1 block text-[13.5px] leading-snug text-muted">{tool.desc}</small>
        </span>
        <span className="hidden items-center justify-between self-stretch sm:flex">
          <span className={cx("rounded-full px-2 py-0.5 text-[11.5px] font-semibold ring-1 ring-inset", cat.soft)}>{cat.name}</span>
          <ArrowRight className={cx("size-4 -translate-x-1 opacity-0 transition group-hover:translate-x-0 group-hover:opacity-100", cat.text)} />
        </span>
      </a>
      <TileStar tool={tool} />
    </div>
  );
}

function ChipLink({ tool, onClick }: { tool: ToolDef; onClick?: () => void }) {
  return (
    <a href={"#" + tool.id} onClick={onClick ? (e) => { e.preventDefault(); onClick(); } : undefined}
      className="inline-flex h-9 items-center gap-2 rounded-full border border-line bg-surface py-1 pl-1 pr-3.5 text-[13.5px] font-medium shadow-sm shadow-slate-900/[.03] transition hover:-translate-y-px hover:border-line-strong hover:shadow-md">
      <ToolIcon tool={tool} size="sm" />
      {tool.name}
    </a>
  );
}

export function Home() {
  const { openTool, pins, recent } = useApp();
  const [text, setText] = useState("");
  const [filter, setFilter] = useState<CatId | "all">("all");
  const taRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const on = (e: Event) => setFilter((e as CustomEvent).detail as CatId);
    window.addEventListener("dt-filter", on);
    return () => window.removeEventListener("dt-filter", on);
  }, []);

  // auto-grow the omnibox
  useEffect(() => {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = Math.min(ta.scrollHeight, 300) + "px";
  }, [text]);

  const matches = useMemo(() => detect(text), [text]);
  const kind = classify(text, matches);
  const results = useMemo(() => (kind === "query" ? search(text) : TOOLS), [kind, text]);
  // Example buttons: most useful first, then any other tool that offers a sample.
  const samples = useMemo(() => {
    const ok = TOOLS.filter((t) => t.sample && detect(t.sample.text)[0]?.tool.id === t.id);
    const rank = (id: string) => { const i = SAMPLE_ORDER.indexOf(id); return i < 0 ? 99 : i; };
    return ok.sort((a, b) => rank(a.id) - rank(b.id));
  }, []);

  const submit = () => {
    if (kind === "data" && matches[0]) openTool(matches[0].tool.id, text);
    else if (kind === "query" && results[0]) openTool(results[0].id);
  };

  const shown = filter === "all" ? results : results.filter((t) => t.cat === filter);
  const recentOnly = recent.filter((id) => !pins.includes(id)).slice(0, 5);

  return (
    <div className="animate-rise">
      <section className="hero-bg">
        <div className="mx-auto max-w-3xl px-4 pb-10 pt-14 text-center sm:px-6 sm:pt-20">
          <span className="inline-flex items-center gap-2 rounded-full border border-line bg-surface/80 px-3.5 py-1.5 text-[12.5px] font-medium text-muted shadow-sm backdrop-blur">
            <span className="size-1.5 rounded-full bg-emerald-500 ring-4 ring-emerald-500/20" />
            {plural(TOOLS.length, "tool")} · runs offline · nothing is uploaded
          </span>
          <h1 className="mt-6 text-[clamp(38px,6.4vw,68px)] font-extrabold leading-[1.02] tracking-[-0.045em]">
            Developer tools,<br />
            <span className="bg-gradient-to-r from-indigo-600 via-violet-600 to-fuchsia-600 bg-clip-text pb-1 text-transparent dark:from-indigo-400 dark:via-violet-400 dark:to-fuchsia-400">all in one tab.</span>
          </h1>
          <p className="mx-auto mt-5 max-w-xl text-[17px] leading-relaxed text-muted text-pretty">
            JSON, Base64, RSA, JWT, KHQR and more. Paste a value and we pick the tool, or type to search. Your keys and data stay on this device.
          </p>

          {/* omnibox */}
          <div className="group/omni relative mx-auto mt-9 max-w-2xl text-left">
            <div className="absolute -inset-px rounded-[22px] bg-gradient-to-r from-indigo-500 via-violet-500 to-fuchsia-500 opacity-30 blur-[2px] transition group-focus-within/omni:opacity-80" aria-hidden="true" />
            <div className="relative rounded-[21px] border border-transparent bg-surface shadow-2xl shadow-indigo-900/10 dark:shadow-black/40">
              <div className="flex items-start gap-3 px-5 pt-4">
                <Search className="mt-1 size-5 shrink-0 text-faint" />
                <textarea
                  ref={taRef}
                  id="omnibox"
                  rows={1}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter" || e.shiftKey) return;
                    if (e.metaKey || e.ctrlKey || !text.includes("\n")) { e.preventDefault(); submit(); }
                  }}
                  spellCheck={false}
                  autoComplete="off"
                  aria-label="Paste a value or search tools"
                  placeholder="Paste JSON, a JWT, a KHQR string, a PEM key, Base64, a timestamp… or search"
                  className="max-h-[300px] min-h-8 flex-1 resize-none bg-transparent pb-3 font-mono text-[14.5px] leading-relaxed text-ink outline-none placeholder:font-sans placeholder:text-[15.5px] placeholder:text-faint"
                />
                {text && (
                  <button type="button" onClick={() => { setText(""); taRef.current?.focus(); }} aria-label="Clear"
                    className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg text-faint hover:bg-sunk hover:text-ink"><X className="size-4" /></button>
                )}
              </div>
              <div className="border-t border-line px-4 py-3" aria-live="polite">
                {kind === "empty" && (
                  <div className="flex flex-wrap items-center gap-2 text-[13px] text-muted">
                    <span className="mr-1 inline-flex items-center gap-1.5"><Sparkles className="size-3.5 text-violet-500" />Try an example:</span>
                    {samples.slice(0, 8).map((t) => (
                      <button key={t.id} type="button" data-sample={t.id} onClick={() => { setText(t.sample!.text); taRef.current?.focus(); }}
                        className="rounded-full border border-line bg-sunk px-2.5 py-1 text-[12.5px] font-medium text-ink transition hover:border-indigo-300 hover:bg-indigo-50 dark:hover:border-indigo-500/40 dark:hover:bg-indigo-500/10">
                        {t.sample!.label}
                      </button>
                    ))}
                  </div>
                )}
                {kind === "query" && (
                  <p className="flex items-center justify-between gap-3 text-[13px] text-muted">
                    <span>{results.length ? `${plural(results.length, "tool")} match “${text.trim()}”` : `No tool matches “${text.trim()}”.`}</span>
                    {results[0] && <span className="flex items-center gap-1.5">Open {results[0].name} <Kbd>↵</Kbd></span>}
                  </p>
                )}
                {kind === "data" && !matches.length && (
                  <p className="text-[13px] text-muted">No tool recognises this text. Pick one from the list below.</p>
                )}
                {kind === "data" && matches[0] && (
                  <div className="flex flex-col gap-2.5">
                    <button type="button" data-open={matches[0].tool.id} onClick={() => openTool(matches[0].tool.id, text)}
                      className="animate-pop flex w-full items-center gap-3.5 rounded-2xl border border-indigo-200 bg-indigo-50/70 p-2.5 pr-4 text-left transition hover:border-indigo-400 dark:border-indigo-500/30 dark:bg-indigo-500/10">
                      <ToolIcon tool={matches[0].tool} />
                      <span className="min-w-0 flex-1">
                        <b className="block text-[15px] font-semibold">{matches[0].tool.name}</b>
                        <small className="block truncate text-[13px] text-muted">{matches[0].note}</small>
                      </span>
                      <span className="flex items-center gap-2 text-[13.5px] font-semibold text-indigo-600 dark:text-indigo-300">Open <CornerDownLeft className="size-4" /></span>
                    </button>
                    {matches.length > 1 && (
                      <div className="flex flex-wrap items-center gap-2 text-[13px] text-muted">
                        Also:
                        {matches.slice(1, 4).map((m) => <ChipLink key={m.tool.id} tool={m.tool} onClick={() => openTool(m.tool.id, text)} />)}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {(pins.length > 0 || recentOnly.length > 0) && (
            <div className="mx-auto mt-8 flex max-w-3xl flex-col items-center gap-3">
              {pins.length > 0 && (
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <span className="mr-1 inline-flex items-center gap-1.5 text-[12.5px] font-semibold uppercase tracking-wider text-faint"><Star className="size-3.5 fill-amber-400 text-amber-400" />Pinned</span>
                  {pins.map((id) => <ChipLink key={id} tool={toolById[id]} />)}
                </div>
              )}
              {recentOnly.length > 0 && (
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <span className="mr-1 inline-flex items-center gap-1.5 text-[12.5px] font-semibold uppercase tracking-wider text-faint"><Clock className="size-3.5" />Recent</span>
                  {recentOnly.map((id) => <ChipLink key={id} tool={toolById[id]} />)}
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      <section id="tools" className="mx-auto max-w-7xl scroll-mt-20 px-4 pb-20 pt-6 sm:px-6 lg:px-8">
        <div className="sticky top-16 z-10 -mx-4 mb-6 flex flex-wrap items-center gap-2 border-b border-line bg-bg/85 px-4 py-3 backdrop-blur-xl sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
          {([{ id: "all", name: "All tools" } as const, ...CATS]).map((c) => {
            const n = c.id === "all" ? results.length : results.filter((t) => t.cat === c.id).length;
            const active = filter === c.id;
            return (
              <button key={c.id} type="button" aria-pressed={active} onClick={() => setFilter(c.id)}
                className={cx("inline-flex h-9 items-center gap-2 rounded-full px-3.5 text-[13.5px] font-semibold transition",
                  active ? "bg-slate-900 text-white shadow-md dark:bg-white dark:text-slate-900" : "text-muted hover:bg-surface hover:text-ink hover:shadow-sm")}>
                {c.id !== "all" && <span className={cx("size-2 rounded-full", catById[c.id].dot)} />}
                {c.name}
                <span className={cx("rounded-full px-1.5 text-[11.5px] tabular-nums", active ? "bg-white/20 dark:bg-slate-900/10" : "bg-sunk")}>{n}</span>
              </button>
            );
          })}
          <span className="ml-auto hidden items-center gap-4 text-[12.5px] text-faint md:flex">
            <span className="inline-flex items-center gap-1.5"><WifiOff className="size-3.5" />Works offline</span>
            <span className="inline-flex items-center gap-1.5"><ShieldCheck className="size-3.5" />No uploads</span>
          </span>
        </div>

        {shown.length === 0 && <p className="py-16 text-center text-muted">No tools here match “{text.trim()}”.</p>}

        {filter === "all" && kind !== "query"
          ? CATS.map((c) => {
              const list = shown.filter((t) => t.cat === c.id);
              if (!list.length) return null;
              return (
                <div key={c.id} id={"cat-" + c.id} className="mb-10 scroll-mt-36">
                  <div className="mb-4 flex items-baseline gap-3">
                    <h2 className="text-[19px] font-bold tracking-tight">{c.name}</h2>
                    <p className="text-[14px] text-muted">{c.blurb}</p>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{list.map((t) => <Tile key={t.id} tool={t} />)}</div>
                </div>
              );
            })
          : <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{shown.map((t) => <Tile key={t.id} tool={t} />)}</div>}
      </section>
    </div>
  );
}
