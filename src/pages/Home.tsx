import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  ArrowRight, ArrowUp, Check, ChevronDown, Clock, ClipboardPaste, CornerDownLeft, FileCode2, Keyboard, Lock,
  Search, ShieldCheck, Sparkles, Star, WifiOff, X, type LucideIcon,
} from "lucide-react";
import { useApp } from "../core/app";
import { CATS, catById, type Cat } from "../core/cats";
import { TOOLS, detect, search, toolById, type Match } from "../core/registry";
import type { CatId, ToolDef } from "../core/types";
import { ToolIcon } from "../components/ToolIcon";
import { Kbd } from "../components/Header";
import { cx } from "../components/ui";
import { plural } from "../lib/bytes";
import { useCountUp, useMotion, useParallax, useReveal } from "../lib/motion";

const SAMPLE_ORDER = ["json-formatter", "jwt-decoder", "khqr-decoder", "unix-timestamp", "pem-inspector", "url-encode", "base64-image", "uuid-generator", "rsa-encrypt"];

/** Inline CSS custom properties. */
const vars = (v: Record<string, string | number>) => v as CSSProperties;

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

function Tile({ tool, delay = 0 }: { tool: ToolDef; delay?: number }) {
  const cat = catById[tool.cat];
  return (
    <div className="reveal group relative" style={vars({ "--d": delay, "--glow": cat.glow })}>
      <a href={"#" + tool.id} data-tool-link={tool.id}
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          e.currentTarget.style.setProperty("--x", `${e.clientX - r.left}px`);
          e.currentTarget.style.setProperty("--y", `${e.clientY - r.top}px`);
        }}
        className="spot flex h-full flex-row items-start gap-4 rounded-2xl border border-line bg-surface/90 p-4 shadow-sm shadow-slate-900/[.03] backdrop-blur transition duration-300 hover:-translate-y-1 hover:shadow-2xl hover:shadow-slate-900/[.08] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-500/25 sm:flex-col sm:p-5 dark:hover:shadow-black/50">
        <span className="transition duration-300 group-hover:-rotate-6 group-hover:scale-110"><ToolIcon tool={tool} /></span>
        <span className="flex-1 pr-8 sm:pr-0">
          <b className="block text-[15.5px] font-semibold tracking-tight">{tool.name}</b>
          <small className="mt-1 block text-[13.5px] leading-snug text-muted">{tool.desc}</small>
        </span>
        <span className="hidden items-center justify-between self-stretch sm:flex">
          <span className={cx("rounded-full px-2 py-0.5 text-[11.5px] font-semibold ring-1 ring-inset", cat.soft)}>{cat.name}</span>
          <span className={cx("inline-flex items-center gap-1 text-[12.5px] font-semibold opacity-0 transition duration-300 -translate-x-2 group-hover:translate-x-0 group-hover:opacity-100", cat.text)}>
            Open <ArrowRight className="size-4" />
          </span>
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

/* ---------- Hero decoration ---------- */

/** Glass cards that float around the headline on wide screens. Decorative only. */
const FLOATERS: { id: string; snippet: string; pos: string; sy: number; sx: number; r: number; dur: number; delay: number }[] = [
  { id: "json-formatter", snippet: '{ "ok": true }', pos: "left-[3%] top-[16%]", sy: 140, sx: 18, r: -4, dur: 6, delay: 0 },
  { id: "base64-text", snippet: "SGVsbG8=", pos: "left-[8%] top-[46%]", sy: 260, sx: 30, r: 3, dur: 7.5, delay: 1.2 },
  { id: "unix-timestamp", snippet: "1765353600", pos: "left-[2%] top-[74%]", sy: 80, sx: 12, r: -2, dur: 6.8, delay: 0.6 },
  { id: "jwt-decoder", snippet: "eyJhbGciOi…", pos: "right-[4%] top-[13%]", sy: 200, sx: 24, r: 4, dur: 7, delay: 0.3 },
  { id: "khqr-decoder", snippet: "000201010212…", pos: "right-[9%] top-[44%]", sy: 110, sx: 16, r: -3, dur: 6.2, delay: 1.6 },
  { id: "uuid-generator", snippet: "0193b6c2-7e…", pos: "right-[2%] top-[72%]", sy: 240, sx: 28, r: 2, dur: 8, delay: 0.9 },
];

function HeroDecor() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
      <div className="plx absolute left-[8%] top-[-6%]" style={vars({ "--sy": "220px", "--sx": "-30px" })}>
        <div className="orb animate-drift" style={vars({ "--c": "var(--color-indigo-400)", "--size": "520px" })} />
      </div>
      <div className="plx absolute right-[4%] top-[2%]" style={vars({ "--sy": "340px", "--sx": "40px" })}>
        <div className="orb animate-drift" style={vars({ "--c": "var(--color-fuchsia-400)", "--size": "460px", "--dur": "22s" })} />
      </div>
      <div className="plx absolute left-[38%] top-[42%]" style={vars({ "--sy": "120px", "--sx": "-20px" })}>
        <div className="orb animate-drift" style={vars({ "--c": "var(--color-sky-400)", "--size": "400px", "--dur": "26s" })} />
      </div>
      {/* slowly turning ring behind the headline */}
      <div className="plx absolute left-1/2 top-[34%] -ml-[330px] -mt-[330px] hidden md:block" style={vars({ "--sy": "160px" })}>
        <div className="animate-spin-slow size-[660px] rounded-full opacity-40 dark:opacity-30"
          style={{ background: "conic-gradient(from 0deg, transparent 0 70%, color-mix(in srgb, var(--color-violet-500) 40%, transparent) 85%, transparent)", mask: "radial-gradient(circle, transparent 64%, #000 65%, #000 66%, transparent 67%)" }} />
      </div>
      <div className="relative mx-auto hidden h-full max-w-[1500px] xl:block">
        {FLOATERS.map((f) => {
          const tool = toolById[f.id];
          if (!tool) return null;
          return (
            <div key={f.id} className={cx("plx absolute", f.pos)} style={vars({ "--sy": `${f.sy}px`, "--sx": `${f.sx}px` })}>
              <div className="animate-float" style={vars({ "--r": `${f.r}deg`, "--dur": `${f.dur}s`, "--delay": `${f.delay}s` })}>
                <div className="animate-rise flex items-center gap-3 rounded-2xl border border-line bg-surface/70 py-2.5 pl-2.5 pr-4 shadow-xl shadow-slate-900/[.06] backdrop-blur-md dark:shadow-black/40"
                  style={{ animationDelay: `${0.4 + f.delay / 2}s` }}>
                  <ToolIcon tool={tool} />
                  <span>
                    <b className="block text-[13px] font-semibold">{tool.name}</b>
                    <code className="block font-mono text-[11.5px] text-faint">{f.snippet}</code>
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Stat({ value, suffix = "", label, icon: Icon, delay }: { value: number; suffix?: string; label: string; icon: LucideIcon; delay: number }) {
  const [ref, n] = useCountUp(value);
  return (
    <div className="reveal flex items-center gap-3.5 px-5 py-4" style={vars({ "--d": delay })}>
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-300"><Icon className="size-5" /></span>
      <span>
        <b className="block text-[24px] font-extrabold leading-none tracking-tight tabular-nums"><span ref={ref}>{n}</span>{suffix}</b>
        <small className="mt-1 block text-[12.5px] text-muted">{label}</small>
      </span>
    </div>
  );
}

/* ---------- Category section ---------- */

function CatSection({ cat, tools, index }: { cat: Cat; tools: ToolDef[]; index: number }) {
  const Icon = cat.icon;
  const flip = index % 2 === 1;
  return (
    <section id={"cat-" + cat.id} data-parallax aria-labelledby={"cat-h-" + cat.id}
      className={cx("relative isolate scroll-mt-32 overflow-clip py-16 sm:py-24", flip && "border-y border-line bg-surface/40 dark:bg-surface/30")}
      style={vars({ "--glow": cat.glow })}>
      <div aria-hidden="true" className={cx("cat-glow plx", flip ? "-right-40" : "-left-40")} style={vars({ "--sy": "-160px", "--sx": "-24px" })} />
      <div aria-hidden="true" className={cx("cat-word plx-x top-6", flip ? "-left-10" : "-right-10")} style={vars({ "--sy": flip ? "160px" : "-160px" })}>{cat.name}</div>

      <div className={cx("mx-auto grid max-w-7xl gap-10 px-4 sm:px-6 lg:gap-16 lg:px-8",
        flip ? "lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]" : "lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]")}>
        <div className={cx("reveal self-start lg:sticky lg:top-40", flip && "lg:order-2")}>
          <div className="flex items-center gap-4">
            <span className="cat-num" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
            <span className="h-px flex-1" style={{ background: "linear-gradient(90deg, color-mix(in srgb, var(--glow) 50%, transparent), transparent)" }} />
          </div>

          <div className="plx mt-10 w-fit" style={vars({ "--sy": "-20px", "--sx": "8px" })}>
            <div className="animate-float relative" style={vars({ "--dur": "5.5s" })}>
              <span className={cx("animate-ping-soft absolute inset-0 rounded-[22px] bg-gradient-to-br", cat.tile)} aria-hidden="true" />
              <span className={cx("relative grid size-[72px] place-items-center rounded-[22px] bg-gradient-to-br text-white shadow-xl ring-1 ring-inset ring-white/25", cat.tile)}>
                <Icon className="size-9" strokeWidth={1.9} aria-hidden="true" />
              </span>
            </div>
          </div>

          <h2 id={"cat-h-" + cat.id} className="mt-6 text-[clamp(30px,4vw,44px)] font-extrabold leading-[1.05] tracking-[-0.035em]">{cat.name}</h2>
          <p className={cx("mt-2 text-[15px] font-semibold", cat.text)}>{cat.blurb}</p>
          <p className="mt-4 text-[16px] leading-relaxed text-muted text-pretty">{cat.about}</p>

          <ul className="mt-6 space-y-2.5">
            {cat.points.map((p) => (
              <li key={p} className="flex items-start gap-3 text-[14.5px] font-medium">
                <span className={cx("mt-px grid size-5 shrink-0 place-items-center rounded-full bg-gradient-to-br text-white", cat.tile)}><Check className="size-3" strokeWidth={3} /></span>
                {p}
              </li>
            ))}
          </ul>

          <p className="mt-7 inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3.5 py-1.5 text-[13px] font-semibold text-muted shadow-sm">
            <span className={cx("size-2 rounded-full", cat.dot)} />
            {plural(tools.length, "tool")} in this group
          </p>
        </div>

        <div className={cx("grid gap-4 self-start sm:grid-cols-2", flip && "lg:order-1")}>
          {tools.map((t, i) => <Tile key={t.id} tool={t} delay={i + 1} />)}
        </div>
      </div>
    </section>
  );
}

/* ---------- About ---------- */

const FEATURES: { icon: LucideIcon; title: string; text: string }[] = [
  { icon: Lock, title: "Private by design", text: "Every tool runs in your browser. Keys, tokens and payloads you paste never leave this device." },
  { icon: WifiOff, title: "Works offline", text: "The whole site is one self-contained file with fonts built in. No network needed after it loads." },
  { icon: ClipboardPaste, title: "Smart paste", text: "Paste a JWT, a KHQR string, a PEM key or some JSON, and the right tool is suggested for you." },
  { icon: Keyboard, title: "Keyboard first", text: "Press / or ⌘K to search, Enter to open the suggested tool. No mouse needed." },
  { icon: Star, title: "Pin favourites", text: "Star the tools you use most. Pinned and recent tools stay on the home page." },
  { icon: FileCode2, title: "Open and tested", text: "React and TypeScript, with unit tests for every converter. RSA output checked against OpenSSL." },
];

function About({ onStart }: { onStart: () => void }) {
  return (
    <section id="about" data-parallax className="relative isolate overflow-clip border-t border-line py-20 sm:py-28">
      <div aria-hidden="true" className="plx absolute left-1/2 top-0 -ml-[400px]" style={vars({ "--sy": "-140px" })}>
        <div className="orb" style={vars({ "--c": "var(--color-violet-400)", "--size": "800px" })} />
      </div>
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="reveal mx-auto max-w-2xl text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-line bg-surface/80 px-3.5 py-1.5 text-[12.5px] font-semibold uppercase tracking-wider text-muted shadow-sm backdrop-blur">
            <Sparkles className="size-3.5 text-violet-500" />About TabkitTool
          </span>
          <h2 className="mt-5 text-[clamp(30px,4.4vw,48px)] font-extrabold leading-[1.05] tracking-[-0.04em]">
            Built for developers who handle{" "}
            <span className="text-shimmer bg-gradient-to-r from-indigo-600 via-fuchsia-500 to-indigo-600 bg-clip-text text-transparent dark:from-indigo-400 dark:via-fuchsia-400 dark:to-indigo-400">sensitive data.</span>
          </h2>
          <p className="mt-5 text-[17px] leading-relaxed text-muted text-pretty">
            Online converters ask you to paste secrets into someone else's server. TabkitTool gives you the same everyday tools for payments, APIs and security work, and keeps everything on your machine.
          </p>
        </div>

        <div className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f, i) => (
            <div key={f.title} className="reveal group rounded-2xl border border-line bg-surface/80 p-6 shadow-sm backdrop-blur transition duration-300 hover:-translate-y-1 hover:shadow-xl hover:shadow-slate-900/[.06] dark:hover:shadow-black/40"
              style={vars({ "--d": i })}>
              <span className="grid size-11 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-lg shadow-indigo-500/30 transition duration-300 group-hover:rotate-6 group-hover:scale-110">
                <f.icon className="size-5" />
              </span>
              <h3 className="mt-4 text-[16.5px] font-bold tracking-tight">{f.title}</h3>
              <p className="mt-1.5 text-[14.5px] leading-relaxed text-muted">{f.text}</p>
            </div>
          ))}
        </div>

        <div className="reveal mt-14 flex justify-center">
          <button type="button" onClick={onStart}
            className="group inline-flex h-12 items-center gap-2.5 rounded-full bg-slate-900 px-6 text-[15px] font-semibold text-white shadow-xl shadow-slate-900/20 transition hover:-translate-y-0.5 hover:shadow-2xl dark:bg-white dark:text-slate-900">
            <ArrowUp className="size-4 transition group-hover:-translate-y-0.5" />Paste something and try it
          </button>
        </div>
      </div>
    </section>
  );
}

/* ---------- Page ---------- */

export function Home() {
  const { openTool, pins, recent } = useApp();
  const [text, setText] = useState("");
  const [filter, setFilter] = useState<CatId | "all">("all");
  const taRef = useRef<HTMLTextAreaElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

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
  const grouped = kind !== "query";

  const motion = useMotion();
  useParallax(rootRef, [filter, grouped]);
  useReveal(rootRef, [filter, grouped, shown.map((t) => t.id).join()]);

  const pickFilter = (id: CatId | "all") => {
    setFilter(id);
    const tools = document.getElementById("tools");
    if (tools && tools.getBoundingClientRect().top < 0) tools.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const backToBox = () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
    setTimeout(() => taRef.current?.focus({ preventScroll: true }), 400);
  };

  return (
    <div ref={rootRef}>
      <section data-parallax className="hero-bg relative isolate overflow-clip">
        <HeroDecor />
        <div className="plx mx-auto max-w-3xl px-4 pb-12 pt-14 text-center sm:px-6 sm:pt-20" style={vars({ "--sy": "70px" })}>
          <span className="animate-rise inline-flex items-center gap-2 rounded-full border border-line bg-surface/80 px-3.5 py-1.5 text-[12.5px] font-medium text-muted shadow-sm backdrop-blur">
            <span className="relative flex size-1.5">
              <span className="animate-ping-soft absolute inset-0 rounded-full bg-emerald-500" />
              <span className="relative size-1.5 rounded-full bg-emerald-500" />
            </span>
            {plural(TOOLS.length, "tool")} · runs offline · private by default
          </span>
          {motion.systemReduces && motion.pref === "auto" && (
            <div role="status" className="mx-auto mt-3 flex w-fit max-w-full flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-2xl border border-amber-300/70 bg-amber-50 px-3.5 py-1.5 text-[13px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
              <Sparkles className="size-3.5 shrink-0" aria-hidden="true" />
              <span>Animations are off because your system has animation effects turned off.</span>
              <button type="button" onClick={() => motion.set("on")}
                className="rounded-lg bg-amber-500 px-2 py-0.5 text-[12.5px] font-semibold text-white shadow-sm transition hover:bg-amber-600">Turn on</button>
              <button type="button" onClick={() => motion.set("off")} aria-label="Keep animations off" title="Keep them off"
                className="grid size-6 place-items-center rounded-md text-amber-700 transition hover:bg-amber-100 dark:text-amber-300 dark:hover:bg-amber-500/20"><X className="size-3.5" /></button>
            </div>
          )}
          <h1 className="mt-6 text-[clamp(40px,7vw,76px)] font-extrabold leading-[1.02] tracking-[-0.045em]">
            <span className="animate-rise inline-block" style={{ animationDelay: ".08s" }}>Developer tools,</span><br />
            <span className="animate-rise text-shimmer inline-block bg-gradient-to-r from-indigo-600 via-fuchsia-500 to-indigo-600 bg-clip-text pb-1 text-transparent dark:from-indigo-400 dark:via-fuchsia-400 dark:to-indigo-400"
              style={{ animationDelay: ".18s" }}>all in one tab.</span>
          </h1>
          <p className="animate-rise mx-auto mt-5 max-w-xl text-[17px] leading-relaxed text-muted text-pretty" style={{ animationDelay: ".28s" }}>
            JSON, Base64, RSA, JWT, KHQR and more. Paste a value and we pick the tool, or type to search. Your data stays on this device unless you turn on end-to-end encrypted history.
          </p>

          {/* omnibox */}
          <div className="animate-rise group/omni relative mx-auto mt-9 max-w-2xl text-left" style={{ animationDelay: ".38s" }}>
            <div className="text-shimmer absolute -inset-px rounded-[22px] bg-gradient-to-r from-indigo-500 via-fuchsia-500 to-indigo-500 opacity-40 blur-[3px] transition group-focus-within/omni:opacity-90" aria-hidden="true" />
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
                        className="rounded-full border border-line bg-sunk px-2.5 py-1 text-[12.5px] font-medium text-ink transition hover:-translate-y-px hover:border-indigo-300 hover:bg-indigo-50 dark:hover:border-indigo-500/40 dark:hover:bg-indigo-500/10">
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
            <div className="animate-rise mx-auto mt-8 flex max-w-3xl flex-col items-center gap-3" style={{ animationDelay: ".48s" }}>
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

          <a href="#tools" onClick={(e) => { e.preventDefault(); document.getElementById("tools")?.scrollIntoView({ behavior: "smooth" }); }}
            className="animate-rise mt-10 inline-flex flex-col items-center gap-1 text-[12.5px] font-medium text-faint transition hover:text-ink" style={{ animationDelay: ".6s" }}>
            Explore the tools
            <ChevronDown className="animate-bounce-y size-4" />
          </a>
        </div>

        {/* stats strip */}
        <div className="mx-auto max-w-5xl px-4 pb-14 sm:px-6">
          <div className="grid grid-cols-2 divide-line overflow-hidden rounded-2xl border border-line bg-surface/70 shadow-sm backdrop-blur-md md:grid-cols-4 md:divide-x [&>*]:border-line max-md:[&>*:nth-child(-n+2)]:border-b max-md:[&>*:nth-child(odd)]:border-r">
            <Stat value={TOOLS.length} label="Tools in one tab" icon={Sparkles} delay={0} />
            <Stat value={CATS.length} label="Categories" icon={Search} delay={1} />
            <Stat value={0} suffix=" bytes" label="Readable by any server" icon={ShieldCheck} delay={2} />
            <Stat value={100} suffix="%" label="Works offline" icon={WifiOff} delay={3} />
          </div>
        </div>
      </section>

      <section id="tools" className="relative scroll-mt-16">
        <div className="sticky top-16 z-10 border-y border-line bg-bg/80 backdrop-blur-xl backdrop-saturate-150">
          <div className="mx-auto flex max-w-7xl items-center gap-2 overflow-x-auto px-4 py-3 [scrollbar-width:none] sm:px-6 lg:px-8">
            {([{ id: "all", name: "All tools" } as const, ...CATS]).map((c) => {
              const n = c.id === "all" ? results.length : results.filter((t) => t.cat === c.id).length;
              const active = filter === c.id;
              return (
                <button key={c.id} type="button" aria-pressed={active} onClick={() => pickFilter(c.id)}
                  className={cx("inline-flex h-9 shrink-0 items-center gap-2 rounded-full px-3.5 text-[13.5px] font-semibold transition duration-300",
                    active ? "bg-slate-900 text-white shadow-md dark:bg-white dark:text-slate-900" : "text-muted hover:bg-surface hover:text-ink hover:shadow-sm")}>
                  {c.id !== "all" && <span className={cx("size-2 rounded-full", catById[c.id].dot)} />}
                  {c.name}
                  <span className={cx("rounded-full px-1.5 text-[11.5px] tabular-nums", active ? "bg-white/20 dark:bg-slate-900/10" : "bg-sunk")}>{n}</span>
                </button>
              );
            })}
            <span className="ml-auto hidden shrink-0 items-center gap-4 pl-4 text-[12.5px] text-faint lg:flex">
              <span className="inline-flex items-center gap-1.5"><WifiOff className="size-3.5" />Works offline</span>
              <span className="inline-flex items-center gap-1.5"><ShieldCheck className="size-3.5" />Private by default</span>
            </span>
          </div>
        </div>

        {shown.length === 0 && <p className="py-20 text-center text-muted">No tools here match “{text.trim()}”.</p>}

        {grouped
          ? CATS.map((c, i) => {
              if (filter !== "all" && filter !== c.id) return null;
              const list = shown.filter((t) => t.cat === c.id);
              if (!list.length) return null;
              return <CatSection key={c.id} cat={c} tools={list} index={i} />;
            })
          : (
            <div className="mx-auto grid max-w-7xl gap-4 px-4 py-10 sm:grid-cols-2 sm:px-6 lg:grid-cols-3 lg:px-8 xl:grid-cols-4">
              {shown.map((t, i) => <Tile key={t.id} tool={t} delay={Math.min(i, 8)} />)}
            </div>
          )}
      </section>

      <About onStart={backToBox} />
    </div>
  );
}
