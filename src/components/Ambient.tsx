import { useEffect, useRef, useState, type CSSProperties } from "react";
import { CloudRain, Coffee, Flame, Headphones, Music2, Pause, Play, Timer, Umbrella, Users, Volume2, VolumeX, Waves, type LucideIcon } from "lucide-react";
import { cx } from "./ui";
import {
  SCENES, SOUND_IDS, activeScene, setLevel, setScene, setSleep, setVolume, toggle, useAmbient, type SoundId,
} from "../lib/ambient";

const SOUND_META: Record<SoundId, { name: string; icon: LucideIcon; color: string }> = {
  chatter: { name: "Café chatter", icon: Users, color: "#f59e0b" },
  cups: { name: "Cups & espresso", icon: Coffee, color: "#ea580c" },
  lofi: { name: "Lo-fi piano", icon: Music2, color: "#8b5cf6" },
  rain: { name: "Rain", icon: CloudRain, color: "#0ea5e9" },
  fire: { name: "Fireplace", icon: Flame, color: "#ef4444" },
  waves: { name: "Ocean waves", icon: Waves, color: "#06b6d4" },
};

const SCENE_META: Record<string, { icon: LucideIcon; tile: string }> = {
  coffee: { icon: Coffee, tile: "from-amber-500 to-orange-600" },
  "rainy-cafe": { icon: Umbrella, tile: "from-sky-500 to-indigo-600" },
  lofi: { icon: Headphones, tile: "from-violet-500 to-fuchsia-600" },
  fireplace: { icon: Flame, tile: "from-orange-500 to-red-600" },
  ocean: { icon: Waves, tile: "from-cyan-500 to-blue-600" },
};

const SLEEP: [number | null, string][] = [[null, "Off"], [15, "15m"], [30, "30m"], [60, "1h"]];

/** Bouncing equaliser bars; they settle low while paused. */
export function Eq({ on, className }: { on: boolean; className?: string }) {
  return (
    <span aria-hidden="true" className={cx("eq", on && "eq-on", className)}>
      {[0, 1, 2, 3, 4].map((i) => <i key={i} style={{ "--i": i } as CSSProperties} />)}
    </span>
  );
}

const lastLevel: Partial<Record<SoundId, number>> = {};

function MixRow({ id, value }: { id: SoundId; value: number }) {
  const m = SOUND_META[id], Icon = m.icon, pct = Math.round(value * 100), on = value > 0;
  return (
    <div className={cx("flex items-center gap-2.5 py-1.5 transition-opacity", !on && "opacity-70")}>
      <button type="button" aria-label={on ? `Mute ${m.name}` : `Turn on ${m.name}`} title={on ? "Mute" : "Turn on"}
        onClick={() => { if (on) { lastLevel[id] = value; setLevel(id, 0); } else setLevel(id, lastLevel[id] ?? 0.6); }}
        style={on ? { background: m.color } : undefined}
        className={cx("grid size-8 shrink-0 place-items-center rounded-lg transition active:scale-90",
          on ? "text-white shadow-sm" : "bg-sunk text-faint hover:text-muted")}>
        <Icon className="size-4" aria-hidden="true" />
      </button>
      <label htmlFor={`mix-${id}`} className="w-[7.4rem] shrink-0 truncate text-[13.5px] font-medium">{m.name}</label>
      <input id={`mix-${id}`} type="range" min={0} max={100} value={pct} aria-valuetext={`${pct}%`}
        onChange={(e) => setLevel(id, Number(e.target.value) / 100)}
        className="mix-range min-w-0 flex-1" style={{ "--v": `${pct}%`, "--c": m.color } as CSSProperties} />
    </div>
  );
}

function Panel() {
  const a = useAmbient();
  const scene = activeScene(a.levels);
  const meta = scene ? SCENE_META[scene.id] : null;
  const HeroIcon = meta?.icon ?? Music2;
  const [, setNow] = useState(0);
  useEffect(() => {
    if (!a.sleepEnd) return;
    const i = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(i);
  }, [a.sleepEnd]);
  const minsLeft = a.sleepEnd ? Math.max(1, Math.ceil((a.sleepEnd - Date.now()) / 60_000)) : 0;
  const vol = Math.round(a.volume * 100);

  return (
    <div role="dialog" aria-label="Relax sounds"
      className="animate-pop absolute right-0 top-[calc(100%+8px)] z-30 w-[23rem] overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl shadow-slate-900/20 max-md:fixed max-md:inset-x-3 max-md:top-[68px] max-md:w-auto">
      <div className="max-h-[calc(100dvh-90px)] overflow-y-auto max-md:max-h-[calc(100dvh-180px)]">
        {/* Now playing */}
        <div className={cx("relative overflow-hidden bg-gradient-to-br p-4 text-white transition-colors duration-500", meta?.tile ?? "from-slate-600 to-indigo-700")}>
          <HeroIcon aria-hidden="true" className={cx("absolute -right-4 -top-3 size-28 text-white/15", a.playing && "animate-float")} strokeWidth={1.4} />
          <div className="relative flex items-center gap-3.5">
            <button type="button" onClick={toggle} aria-label={a.playing ? "Pause" : "Play"}
              className="relative grid size-14 shrink-0 place-items-center rounded-full bg-white text-slate-900 shadow-lg shadow-black/20 transition hover:scale-105 active:scale-95">
              {a.playing && <span aria-hidden="true" className="animate-ping-soft absolute inset-0 rounded-full bg-white/70" />}
              {a.playing ? <Pause className="relative size-6 fill-current" /> : <Play className="relative size-6 translate-x-0.5 fill-current" />}
            </button>
            <div className="min-w-0 flex-1">
              <p className="text-[11.5px] font-semibold uppercase tracking-wider text-white/75">Relax sounds</p>
              <p className="truncate text-[19px] font-bold leading-tight">{scene?.name ?? "Your mix"}</p>
              <p className="mt-0.5 text-[12.5px] text-white/85">
                {a.playing ? "Playing" : "Paused"}{a.sleepEnd ? ` · stops in ${minsLeft} min` : ""}
              </p>
            </div>
            <Eq on={a.playing} className="text-white" />
          </div>
        </div>

        {/* Scenes */}
        <div className="p-3 pb-2">
          <p className="px-1 pb-2 text-[11.5px] font-semibold uppercase tracking-wider text-faint">Scenes</p>
          <div className="grid grid-cols-5 gap-1">
            {SCENES.map((s) => {
              const sm = SCENE_META[s.id], Icon = sm.icon, active = scene?.id === s.id;
              return (
                <button key={s.id} type="button" aria-pressed={active} onClick={() => setScene(s.id)}
                  className={cx("group flex flex-col items-center gap-1.5 rounded-xl px-1 pb-1.5 pt-2 text-center transition hover:bg-sunk", active && "bg-sunk")}>
                  <span className={cx("grid size-10 place-items-center rounded-xl bg-gradient-to-br text-white shadow-md transition group-hover:-translate-y-0.5", sm.tile,
                    active && "ring-2 ring-indigo-500 ring-offset-2 ring-offset-surface")}>
                    <Icon className="size-5" aria-hidden="true" />
                  </span>
                  <span className={cx("text-[11px] font-semibold leading-tight", active ? "text-ink" : "text-muted")}>{s.short}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Mixer */}
        <div className="border-t border-line px-3 py-2">
          <p className="px-1 pb-1 pt-1 text-[11.5px] font-semibold uppercase tracking-wider text-faint">Mix your own</p>
          {SOUND_IDS.map((id) => <MixRow key={id} id={id} value={a.levels[id]} />)}
        </div>

        {/* Volume and sleep timer */}
        <div className="space-y-3 border-t border-line bg-sunk/60 p-3">
          <div className="flex items-center gap-2.5">
            <span className="grid size-8 shrink-0 place-items-center text-muted">
              {vol === 0 ? <VolumeX className="size-[18px]" /> : <Volume2 className="size-[18px]" />}
            </span>
            <label htmlFor="mix-volume" className="w-[7.4rem] shrink-0 text-[13.5px] font-semibold">Volume</label>
            <input id="mix-volume" type="range" min={0} max={100} value={vol} aria-valuetext={`${vol}%`}
              onChange={(e) => setVolume(Number(e.target.value) / 100)}
              className="mix-range min-w-0 flex-1" style={{ "--v": `${vol}%`, "--c": "#6366f1" } as CSSProperties} />
          </div>
          <div className="flex items-center gap-2.5">
            <span className="grid size-8 shrink-0 place-items-center text-muted"><Timer className="size-[18px]" /></span>
            <span className="w-[7.4rem] shrink-0 text-[13.5px] font-semibold">Sleep timer</span>
            <div role="group" aria-label="Sleep timer" className="flex min-w-0 flex-1 rounded-lg bg-bg p-0.5 ring-1 ring-inset ring-line">
              {SLEEP.map(([m, label]) => (
                <button key={label} type="button" aria-pressed={a.sleepMin === m} onClick={() => setSleep(m)}
                  className={cx("flex-1 rounded-md py-1 text-[12.5px] font-semibold transition",
                    a.sleepMin === m ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink")}>
                  {label}
                </button>
              ))}
            </div>
          </div>
          <p className="px-1 text-[12px] leading-relaxed text-faint">
            Made live in your browser, so nothing is downloaded. It keeps playing while you use the tools.
          </p>
        </div>
      </div>
    </div>
  );
}

/** Header button: a coffee cup whose steam rises while sound plays. Opens the sound panel. */
export function AmbientMenu() {
  const a = useAmbient();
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
  if (!a.supported) return null;
  return (
    <div className="relative" ref={ref} data-ambient>
      <button type="button" aria-label={a.playing ? "Relax sounds, playing" : "Relax sounds"} aria-expanded={open} title="Relax sounds"
        onClick={() => setOpen(!open)}
        className={cx("relative grid size-10 place-items-center rounded-xl transition hover:bg-sunk active:scale-90",
          a.playing ? "text-amber-600 dark:text-amber-400" : "text-muted hover:text-ink")}>
        {a.playing && <span aria-hidden="true" className="absolute inset-1 rounded-lg bg-amber-400/15 ring-1 ring-inset ring-amber-400/30" />}
        <Coffee aria-hidden="true" className={cx("relative size-[18px] overflow-visible", a.playing && "cup-steam")} />
      </button>
      {open && <Panel />}
    </div>
  );
}
