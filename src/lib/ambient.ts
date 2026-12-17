import { useSyncExternalStore } from "react";
import { store } from "./store";
import { buildSynth, levelGain, SOUND_IDS, type Levels, type SoundId, type SynthGraph } from "./ambient-synth";

export { SOUND_IDS, type Levels, type SoundId };

export interface Scene { id: string; name: string; short: string; levels: Partial<Levels> }

export const SCENES: Scene[] = [
  { id: "coffee", name: "Coffee shop", short: "Coffee shop", levels: { chatter: 0.9, cups: 0.7, lofi: 0.55 } },
  { id: "rainy-cafe", name: "Rainy café", short: "Rainy café", levels: { chatter: 0.65, cups: 0.5, rain: 0.75 } },
  { id: "lofi", name: "Lo-fi focus", short: "Lo-fi", levels: { lofi: 0.85, rain: 0.4 } },
  { id: "fireplace", name: "Cozy fireplace", short: "Fireplace", levels: { fire: 0.9, rain: 0.45 } },
  { id: "ocean", name: "Ocean waves", short: "Ocean", levels: { waves: 0.95 } },
];

const ZERO = Object.fromEntries(SOUND_IDS.map((id) => [id, 0])) as Levels;
export const sceneLevels = (s: Scene): Levels => ({ ...ZERO, ...s.levels });
export const activeScene = (lv: Levels) =>
  SCENES.find((s) => { const want = sceneLevels(s); return SOUND_IDS.every((id) => Math.abs(want[id] - lv[id]) < 0.005); }) ?? null;

export interface AmbientState {
  supported: boolean;
  playing: boolean;
  levels: Levels;
  volume: number;
  /** Sleep timer: when the sound fades out (ms since epoch), and the minutes chosen. */
  sleepEnd: number | null;
  sleepMin: number | null;
}

interface Saved { levels?: Partial<Levels>; volume?: number; on?: boolean }
const saved = store.get<Saved>("ambient", {});
const AC: typeof AudioContext | undefined = typeof window === "undefined" ? undefined
  : window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

let state: AmbientState = {
  supported: !!AC,
  playing: false,
  levels: { ...ZERO, ...(saved.levels ?? SCENES[0].levels) },
  volume: saved.volume ?? 0.7,
  sleepEnd: null,
  sleepMin: null,
};

const listeners = new Set<() => void>();
function set(patch: Partial<AmbientState>) {
  state = { ...state, ...patch };
  store.set("ambient", { levels: state.levels, volume: state.volume, on: state.playing } satisfies Saved);
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const getState = () => state;
export const useAmbient = () => useSyncExternalStore(subscribe, getState, getState);

let ctx: AudioContext | null = null;
let graph: SynthGraph | null = null;
let master: GainNode | null = null;
let fade: GainNode | null = null;
let ticker: number | undefined;
let suspendTimer: number | undefined;
let sleepTimer: number | undefined;
const LOOKAHEAD = 1.2;
const masterGain = (v: number) => 2.5 * v * v;

function ensure(): AudioContext | null {
  if (ctx || !AC) return ctx;
  // iOS: keep playing when the ring/silent switch is on silent.
  const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
  if (session) try { session.type = "playback"; } catch { /* not allowed */ }
  ctx = new AC({ latencyHint: "playback" });
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -12; comp.knee.value = 8; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.25;
  comp.connect(ctx.destination);
  fade = ctx.createGain(); fade.gain.value = 0; fade.connect(comp);
  master = ctx.createGain(); master.gain.value = masterGain(state.volume); master.connect(fade);
  graph = buildSynth(ctx, master, () => state.levels);
  for (const id of SOUND_IDS) graph.bus[id].gain.value = levelGain(id, state.levels[id]);
  return ctx;
}

/** Glide a parameter from wherever it is now. */
function glide(param: AudioParam, value: number, tau: number) {
  if (!ctx) return;
  const t = ctx.currentTime;
  if (typeof param.cancelAndHoldAtTime === "function") param.cancelAndHoldAtTime(t);
  else { param.cancelScheduledValues(t); param.setValueAtTime(param.value, t); }
  param.setTargetAtTime(value, t, tau);
}

function applyLevels() {
  if (graph) for (const id of SOUND_IDS) glide(graph.bus[id].gain, levelGain(id, state.levels[id]), 0.12);
}

export function play() {
  const c = ensure();
  if (!c || !graph || !fade) return;
  if (SOUND_IDS.every((id) => state.levels[id] === 0)) { state = { ...state, levels: sceneLevels(SCENES[0]) }; applyLevels(); }
  window.clearTimeout(suspendTimer);
  void c.resume();
  glide(fade.gain, 1, 0.5);
  const g = graph;
  g.tick(c.currentTime + LOOKAHEAD);
  if (ticker === undefined) ticker = window.setInterval(() => g.tick(c.currentTime + LOOKAHEAD), 250);
  set({ playing: true });
}

export function pause(fadeSeconds = 0.6) {
  window.clearTimeout(sleepTimer);
  set({ playing: false, sleepEnd: null, sleepMin: null });
  if (!ctx || !fade) return;
  glide(fade.gain, 0, fadeSeconds / 4);
  window.clearTimeout(suspendTimer);
  suspendTimer = window.setTimeout(() => {
    window.clearInterval(ticker); ticker = undefined;
    void ctx?.suspend();
  }, fadeSeconds * 1000 + 400);
}

export const toggle = () => (state.playing ? pause() : play());

export function setLevel(id: SoundId, v: number) {
  set({ levels: { ...state.levels, [id]: v } });
  applyLevels();
  if (v > 0 && !state.playing) play();
}

export function setScene(id: string) {
  const s = SCENES.find((x) => x.id === id);
  if (!s) return;
  set({ levels: sceneLevels(s) });
  applyLevels();
  if (!state.playing) play();
}

export function setVolume(v: number) {
  set({ volume: v });
  if (master) glide(master.gain, masterGain(v), 0.06);
}

/** Fade out after `minutes`; null turns the timer off. */
export function setSleep(minutes: number | null) {
  window.clearTimeout(sleepTimer);
  if (!minutes) { set({ sleepEnd: null, sleepMin: null }); return; }
  if (!state.playing) play();
  set({ sleepEnd: Date.now() + minutes * 60_000, sleepMin: minutes });
  sleepTimer = window.setTimeout(() => pause(8), minutes * 60_000);
}

// If sound was on when the page was last open, start it again on the first click or key press
// (browsers only allow audio after one). A click on the sound button itself is left to the button.
if (state.supported && saved.on) {
  const resume = (e: Event) => {
    if (e instanceof KeyboardEvent && e.key === "Escape") return;
    window.removeEventListener("click", resume, true);
    window.removeEventListener("keydown", resume, true);
    if ((e.target as Element | null)?.closest?.("[data-ambient]")) return;
    if (!state.playing) play();
  };
  window.addEventListener("click", resume, true);
  window.addEventListener("keydown", resume, true);
}
