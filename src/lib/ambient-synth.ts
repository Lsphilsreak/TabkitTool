/**
 * Relax sounds, generated live with the Web Audio API: nothing is downloaded, so the page
 * stays a single offline file. Each sound is a layer with its own gain ("bus"); continuous
 * beds are looped noise through filters, and events (voices, cups, chords, waves, thunder)
 * are scheduled a little ahead of time by tick().
 *
 * This file has no imports so it can be rendered offline (OfflineAudioContext) for checks.
 */

export type SoundId = "chatter" | "cups" | "lofi" | "rain" | "fire" | "waves";
export type Levels = Record<SoundId, number>;
export const SOUND_IDS: SoundId[] = ["chatter", "cups", "lofi", "rain", "fire", "waves"];

/** Gain of each layer at full level, so every slider at 100% is about equally loud. */
// Measured offline (scripts: render 30 s, high-pass 200 Hz, RMS): every layer lands near -24 dB,
// except cups, which is set by its peaks so clinks stay accents.
export const CALIBRATION: Levels = { chatter: 1.1, cups: 0.3, lofi: 0.55, rain: 0.51, fire: 0.77, waves: 0.8 };

/** Slider (0–1) to gain: squared, so the bottom of the slider is fine-grained. */
export const levelGain = (id: SoundId, v: number) => CALIBRATION[id] * Math.max(0, Math.min(1, v)) ** 2;

export interface SynthGraph {
  bus: Record<SoundId, GainNode>;
  /** Schedule events up to `until` (context time) for every layer whose level is above zero. */
  tick(until: number): void;
}

const rnd = (a = 0, b = 1) => a + Math.random() * (b - a);
const pick = <T,>(xs: readonly T[]) => xs[Math.floor(Math.random() * xs.length)];
const midiHz = (m: number) => 440 * 2 ** ((m - 69) / 12);

/** Noise that loops without a click: the tail is cross-faded into the head. */
function noiseBuffer(ctx: BaseAudioContext, seconds: number, color: "white" | "pink" | "brown", channels = 1) {
  const sr = ctx.sampleRate, len = Math.floor(seconds * sr), fadeLen = Math.floor(0.08 * sr);
  const buf = ctx.createBuffer(channels, len, sr);
  for (let ch = 0; ch < channels; ch++) {
    const raw = new Float32Array(len + fadeLen);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
    for (let i = 0; i < raw.length; i++) {
      const w = Math.random() * 2 - 1;
      if (color === "white") raw[i] = w * 0.5;
      else if (color === "pink") {
        b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
        b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
        raw[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926;
      } else { last = (last + 0.02 * w) / 1.02; raw[i] = last * 3.5; }
    }
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = raw[i];
    for (let i = 0; i < fadeLen; i++) { const k = i / fadeLen; d[i] = raw[i] * k + raw[len + i] * (1 - k); }
  }
  return buf;
}

/** A loop of short noise bursts: rain drops, fire crackles or vinyl dust. Bursts wrap around the seam. */
function burstBuffer(ctx: BaseAudioContext, seconds: number, perSecond: number,
  burst: () => { n: number; gap: [number, number]; amp: () => number; tau: [number, number]; ring?: number }) {
  const sr = ctx.sampleRate, len = Math.floor(seconds * sr);
  const buf = ctx.createBuffer(2, len, sr);
  const L = buf.getChannelData(0), R = buf.getChannelData(1);
  const events = Math.round(seconds * perSecond);
  for (let e = 0; e < events; e++) {
    const b = burst(), pan = Math.random();
    let at = Math.floor(Math.random() * len);
    for (let k = 0; k < b.n; k++) {
      const a = b.amp(), tau = rnd(b.tau[0], b.tau[1]) * sr, n = Math.floor(tau * 7);
      const ring = b.ring ? (2 * Math.PI * b.ring * rnd(0.7, 1.4)) / sr : 0;
      for (let i = 0; i < n; i++) {
        const env = a * Math.exp(-i / tau);
        const s = ring ? Math.sin(i * ring) * env : (Math.random() * 2 - 1) * env;
        const j = (at + i) % len;
        L[j] += s * (1 - pan); R[j] += s * pan;
      }
      at += Math.floor(rnd(b.gap[0], b.gap[1]) * sr);
    }
  }
  return buf;
}

/** A small, warm room for the café and the piano. */
function roomImpulse(ctx: BaseAudioContext, seconds: number, decay: number) {
  const sr = ctx.sampleRate, len = Math.floor(seconds * sr), pre = Math.floor(0.012 * sr);
  const buf = ctx.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let lp = 0;
    for (let i = pre; i < len; i++) {
      const t = (i - pre) / sr;
      lp += (Math.random() * 2 - 1 - lp) * 0.35; // darker tail
      d[i] = lp * Math.exp(-t * decay);
    }
  }
  return buf;
}

// Vowel formants (F1, F2) for the café's distant voices.
const VOWELS: [number, number][] = [[730, 1090], [530, 1840], [300, 2250], [570, 840], [440, 1020], [660, 1700], [390, 1990]];

// Lo-fi chords: [bass, ...voicing] as MIDI notes, one chord per bar.
const PROGRESSIONS: number[][][] = [
  [[38, 53, 57, 60, 64], [43, 53, 59, 64, 69], [48, 52, 55, 59, 62], [45, 55, 61, 65, 70]], // Dm9 G13 Cmaj9 A7b9
  [[41, 57, 60, 64, 67], [40, 55, 59, 62, 66], [38, 53, 57, 60, 64], [36, 52, 55, 59, 62]], // Fmaj9 Em9 Dm9 Cmaj9
];
const MELODY = [72, 74, 76, 79, 81, 84];

export function buildSynth(ctx: BaseAudioContext, out: AudioNode, levels: () => Levels): SynthGraph {
  const now = () => ctx.currentTime;
  const gain = (v: number) => { const g = ctx.createGain(); g.gain.value = v; return g; };
  const filt = (type: BiquadFilterType, f: number, q = 0.707) => {
    const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b;
  };
  const pan = (p: number) => { const n = ctx.createStereoPanner(); n.pan.value = p; return n; };
  const chain = (...nodes: AudioNode[]) => { for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]); return nodes[nodes.length - 1]; };
  const loop = (buf: AudioBuffer, rate = 1) => {
    const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate;
    s.start(0, Math.random() * buf.duration); return s;
  };
  /** A one-shot slice of a noise buffer. */
  const shot = (buf: AudioBuffer, t: number, dur: number) => {
    const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true;
    s.start(t, Math.random() * buf.duration); s.stop(t + dur); return s;
  };
  const lfo = (freq: number, depth: number, target: AudioParam) => {
    const o = ctx.createOscillator(); o.frequency.value = freq; o.connect(gain(depth)).connect(target); o.start(); return o;
  };
  /** Disconnect a one-shot's chain once its source ends, so nothing piles up over hours. */
  const cleanup = (src: AudioScheduledSourceNode, head: AudioNode) => { src.onended = () => head.disconnect(); };

  const white = noiseBuffer(ctx, 6, "white");
  const pink = noiseBuffer(ctx, 7, "pink");
  const brown = noiseBuffer(ctx, 8, "brown");

  const reverb = ctx.createConvolver();
  reverb.buffer = roomImpulse(ctx, 2.2, 3.4);
  reverb.connect(out);
  const send = (from: AudioNode, amount: number) => from.connect(gain(amount)).connect(reverb);

  const bus = {} as Record<SoundId, GainNode>;
  for (const id of SOUND_IDS) { bus[id] = gain(0); bus[id].connect(out); }

  /* ---------------- Café chatter: room tone + six distant voices ---------------- */
  chain(loop(brown), filt("lowpass", 320), gain(0.22), bus.chatter);
  chain(loop(pink), filt("bandpass", 650, 0.6), gain(0.18), bus.chatter);
  send(bus.chatter, 0.55);

  interface Voice { osc: OscillatorNode; f1: BiquadFilterNode; f2: BiquadFilterNode; env: GainNode; cons: GainNode; base: number; female: boolean; next: number; phraseStart: number; phraseEnd: number }
  const voices: Voice[] = [];
  for (let i = 0; i < 6; i++) {
    const female = i % 2 === 1;
    const base = female ? rnd(180, 235) : rnd(100, 135);
    const osc = ctx.createOscillator(); osc.type = "sawtooth"; osc.frequency.value = base; osc.start();
    const src = gain(1);
    osc.connect(gain(0.55)).connect(src);
    loop(pink).connect(gain(0.9)).connect(src);
    const f1 = filt("bandpass", 600, 5), f2 = filt("bandpass", 1500, 7), env = gain(0);
    src.connect(f1).connect(env);
    src.connect(f2).connect(gain(0.7)).connect(env);
    const near = Math.random();
    const p = pan(rnd(-0.75, 0.75));
    chain(env, filt("lowpass", 1100 + near * 1500), p, gain(0.5 + near * 0.7), bus.chatter);
    const cons = gain(0);
    chain(loop(white), filt("highpass", 3200), cons, p);
    voices.push({ osc, f1, f2, env, cons, base, female, next: 0, phraseStart: 0, phraseEnd: -1 });
  }
  function tickChatter(until: number) {
    const t0 = now();
    for (const v of voices) {
      if (v.next < t0) v.next = t0 + rnd(0, 1.5);
      while (v.next < until) {
        let t = v.next;
        if (t > v.phraseEnd) { v.phraseStart = t; v.phraseEnd = t + rnd(1.4, 5.5); }
        const progress = (t - v.phraseStart) / (v.phraseEnd - v.phraseStart);
        const dur = rnd(0.08, 0.24), amp = rnd(0.45, 1);
        const [a, b] = pick(VOWELS), k = v.female ? 1.17 : 1;
        v.f1.frequency.setTargetAtTime(a * k, t, 0.025);
        v.f2.frequency.setTargetAtTime(b * k, t, 0.03);
        v.osc.frequency.setTargetAtTime(v.base * (1 + rnd(-0.12, 0.14)) * (1.06 - 0.16 * progress), t, 0.04);
        if (Math.random() < 0.4) { // a consonant just before the vowel
          v.cons.gain.setTargetAtTime(0.35 * amp, Math.max(t0, t - 0.03), 0.006);
          v.cons.gain.setTargetAtTime(0, t, 0.012);
        }
        v.env.gain.setTargetAtTime(amp, t, 0.018);
        v.env.gain.setTargetAtTime(0, t + dur, 0.035);
        t += dur + rnd(0.03, 0.12);
        v.next = t > v.phraseEnd ? v.phraseEnd + rnd(0.7, 3.8) : t;
      }
    }
  }

  /* ---------------- Cups, spoons and the espresso machine ---------------- */
  send(bus.cups, 0.7);
  const CUP: [number, number, number][] = [[1, 1, 0.5], [2.32, 0.45, 0.32], [4.25, 0.22, 0.18], [6.63, 0.1, 0.1]];
  function clink(t: number, f: number, a: number) {
    const head = pan(rnd(-0.65, 0.65));
    head.connect(bus.cups);
    let first: OscillatorNode | null = null;
    for (const [ratio, amp, decay] of CUP) {
      const o = ctx.createOscillator(); o.frequency.value = f * ratio * rnd(0.995, 1.005);
      const e = ctx.createGain();
      e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(a * amp, t + 0.002);
      e.gain.exponentialRampToValueAtTime(0.0001, t + decay * rnd(0.8, 1.2));
      o.connect(e).connect(head); o.start(t); o.stop(t + decay * 1.3 + 0.05); first ??= o;
    }
    const tick = shot(white, t, 0.015), te = ctx.createGain();
    te.gain.setValueAtTime(a * 0.5, t); te.gain.exponentialRampToValueAtTime(0.001, t + 0.012);
    chain(tick, filt("highpass", 4000), te, head);
    if (first) cleanup(first, head); // the fundamental rings longest
  }
  function steam(t: number) {
    const dur = rnd(2.5, 5), head = pan(rnd(-0.5, 0.5)), e = ctx.createGain();
    const src = shot(white, t, dur + 1.2);
    chain(src, filt("bandpass", rnd(3200, 4800), 0.9), filt("highpass", 1500), e, head, bus.cups);
    e.gain.setValueAtTime(0, t); e.gain.setTargetAtTime(0.32, t, 0.15);
    for (let s = 0.4; s < dur; s += rnd(0.2, 0.5)) e.gain.setTargetAtTime(rnd(0.22, 0.36), t + s, 0.08);
    e.gain.setTargetAtTime(0, t + dur, 0.3);
    cleanup(src, head);
  }
  let cupsNext = 0, steamNext = 0;
  function tickCups(until: number) {
    const t0 = now();
    if (cupsNext < t0) cupsNext = t0 + rnd(0.3, 2);
    if (steamNext < t0) steamNext = t0 + rnd(12, 30);
    while (cupsNext < until) {
      const t = cupsNext, r = Math.random();
      if (r < 0.5) clink(t, rnd(1600, 3300), rnd(0.5, 1));
      else if (r < 0.8) { // stirring with a spoon
        const f = rnd(2200, 3400), n = Math.floor(rnd(3, 7)), gap = rnd(0.12, 0.2);
        for (let k = 0; k < n; k++) clink(t + k * gap * rnd(0.9, 1.1), f, rnd(0.18, 0.32));
      } else { // cup down on a saucer
        const f = rnd(900, 1300); clink(t, f, 0.9); clink(t + rnd(0.02, 0.05), f * 1.6, 0.4);
      }
      cupsNext = t + rnd(1.2, 5.5);
    }
    while (steamNext < until) { steam(steamNext); steamNext += rnd(35, 75); }
  }

  /* ---------------- Rain: wash, roof rumble, drops, distant thunder ---------------- */
  const swell = gain(0.85);
  lfo(0.045, 0.15, swell.gain);
  chain(swell, filt("highpass", 380), filt("lowpass", 5800), bus.rain);
  for (const side of [-0.6, 0.6]) chain(loop(pink), pan(side), swell);
  chain(loop(brown), filt("lowpass", 200), gain(0.55), bus.rain);
  const drops = burstBuffer(ctx, 9, 70, () => ({ n: 1, gap: [0, 0], amp: () => 0.05 + 0.6 * Math.random() ** 3, tau: [0.0006, 0.0035] }));
  chain(loop(drops), filt("highpass", 900), gain(0.9), bus.rain);
  const plips = burstBuffer(ctx, 11, 9, () => ({ n: 1, gap: [0, 0], amp: () => rnd(0.04, 0.16), tau: [0.006, 0.014], ring: 2600 }));
  chain(loop(plips), gain(0.8), bus.rain);
  let thunderNext = 0;
  function tickRain(until: number) {
    const t0 = now();
    if (thunderNext < t0) thunderNext = t0 + rnd(25, 60);
    while (thunderNext < until) {
      const t = thunderNext, e = ctx.createGain(), src = shot(brown, t, 14);
      chain(src, filt("lowpass", 110), e, pan(rnd(-0.4, 0.4)), bus.rain);
      e.gain.setValueAtTime(0, t); e.gain.setTargetAtTime(rnd(1.2, 2), t, 0.5); e.gain.setTargetAtTime(0, t + 1.6, 2);
      cleanup(src, e);
      thunderNext = t + rnd(55, 140);
    }
  }

  /* ---------------- Fireplace: roar, hiss, crackles and pops ---------------- */
  const roar = gain(0.85);
  lfo(0.17, 0.22, roar.gain); lfo(0.061, 0.14, roar.gain);
  chain(loop(brown), filt("lowpass", 240), roar, bus.fire);
  const hiss = gain(0.12);
  lfo(0.33, 0.05, hiss.gain);
  chain(loop(pink), filt("bandpass", 2800, 0.7), hiss, bus.fire);
  const crackle = burstBuffer(ctx, 14, 5, () => {
    const pop = Math.random() < 0.08;
    return pop
      ? { n: 1, gap: [0, 0], amp: () => rnd(0.6, 1), tau: [0.002, 0.004] }
      : { n: Math.floor(rnd(1, 7)), gap: [0.0008, 0.02], amp: () => 0.08 + 0.7 * Math.random() ** 2, tau: [0.0002, 0.0012] };
  });
  chain(loop(crackle), filt("highpass", 450), gain(1), bus.fire);
  send(bus.fire, 0.15);

  /* ---------------- Ocean waves ---------------- */
  const waveLp = filt("lowpass", 500), waveGain = gain(0.2);
  for (const side of [-0.5, 0.5]) chain(loop(pink), pan(side), waveLp);
  chain(waveLp, waveGain, bus.waves);
  chain(loop(brown), filt("lowpass", 140), gain(0.35), bus.waves);
  const foam = gain(0);
  chain(loop(white), filt("highpass", 2400), foam, bus.waves);
  let waveNext = 0;
  function tickWaves(until: number) {
    const t0 = now();
    if (waveNext < t0) waveNext = t0;
    while (waveNext < until) {
      const t = waveNext, rise = rnd(2.4, 4.2), recede = rnd(3.5, 6.5), crash = t + rise;
      waveGain.gain.setTargetAtTime(rnd(0.9, 1.3), t, rise / 3);
      waveLp.frequency.setTargetAtTime(rnd(1500, 2800), t, rise / 3);
      foam.gain.setTargetAtTime(rnd(0.12, 0.22), crash - 0.4, 0.25);
      foam.gain.setTargetAtTime(0, crash + 0.3, 0.7);
      waveGain.gain.setTargetAtTime(0.18, crash, recede / 3);
      waveLp.frequency.setTargetAtTime(420, crash, recede / 2.5);
      waveNext = crash + recede * rnd(0.7, 0.95);
    }
  }

  /* ---------------- Lo-fi piano: FM electric piano, bass, soft drums, vinyl ---------------- */
  const lofiIn = gain(1);
  const wow = ctx.createDelay(0.05); wow.delayTime.value = 0.012;
  lfo(0.45, 0.0016, wow.delayTime); // tape wobble
  chain(lofiIn, wow, filt("lowpass", 3400), filt("highpass", 45), bus.lofi);
  send(bus.lofi, 0.3);
  const vinyl = burstBuffer(ctx, 10, 14, () => ({ n: 1, gap: [0, 0], amp: () => 0.03 + 0.25 * Math.random() ** 4, tau: [0.00015, 0.0006] }));
  chain(loop(vinyl), filt("bandpass", 2600, 0.5), gain(0.9), bus.lofi);
  chain(loop(pink), filt("bandpass", 4000, 0.4), gain(0.025), bus.lofi);

  function ep(t: number, midi: number, vel: number, dur: number) {
    const f = midiHz(midi);
    const car = ctx.createOscillator(), mod = ctx.createOscillator(), idx = ctx.createGain(), e = ctx.createGain();
    car.frequency.value = f; mod.frequency.value = f;
    idx.gain.setValueAtTime(f * 1.6, t); idx.gain.setTargetAtTime(f * 0.18, t, 0.14);
    mod.connect(idx).connect(car.frequency);
    e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(vel, t + 0.005);
    e.gain.setTargetAtTime(vel * 0.42, t + 0.005, 0.35); e.gain.setTargetAtTime(0, t + dur, 0.2);
    car.connect(e).connect(lofiIn);
    car.start(t); mod.start(t); car.stop(t + dur + 1.2); mod.stop(t + dur + 1.2);
    cleanup(car, e);
  }
  function bass(t: number, midi: number, vel: number, dur: number) {
    const f = midiHz(midi), e = ctx.createGain();
    e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(vel, t + 0.015);
    e.gain.setTargetAtTime(vel * 0.6, t + 0.02, 0.3); e.gain.setTargetAtTime(0, t + dur, 0.08);
    e.connect(lofiIn);
    for (const [mul, g] of [[1, 1], [2, 0.35]] as const) {
      const o = ctx.createOscillator(); o.frequency.value = f * mul; o.connect(gain(g)).connect(e);
      o.start(t); o.stop(t + dur + 0.6); if (mul === 1) cleanup(o, e);
    }
  }
  function kick(t: number, vel: number) {
    const o = ctx.createOscillator(), e = ctx.createGain();
    o.frequency.setValueAtTime(115, t); o.frequency.exponentialRampToValueAtTime(44, t + 0.09);
    e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(vel, t + 0.003); e.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
    chain(o, e, lofiIn); o.start(t); o.stop(t + 0.4); cleanup(o, e);
  }
  function snare(t: number, vel: number) {
    const src = shot(white, t, 0.22), e = ctx.createGain();
    e.gain.setValueAtTime(vel, t); e.gain.setTargetAtTime(0, t + 0.004, 0.045);
    chain(src, filt("bandpass", 1800, 0.9), e, lofiIn); cleanup(src, e);
    const o = ctx.createOscillator(), b = ctx.createGain();
    o.frequency.setValueAtTime(190, t); o.frequency.exponentialRampToValueAtTime(150, t + 0.08);
    b.gain.setValueAtTime(vel * 0.5, t); b.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    chain(o, b, lofiIn); o.start(t); o.stop(t + 0.12); cleanup(o, b);
  }
  function hat(t: number, vel: number) {
    const src = shot(white, t, 0.08), e = ctx.createGain();
    e.gain.setValueAtTime(vel, t); e.gain.setTargetAtTime(0, t + 0.002, 0.012);
    chain(src, filt("highpass", 7000), e, pan(0.25), lofiIn); cleanup(src, e);
  }

  const BEAT = 60 / 72, EIGHTH = BEAT / 2, SWING = 0.07 * BEAT;
  let lofiNext = 0, step = 0, bar = 0, prog = 0;
  function tickLofi(until: number) {
    const t0 = now();
    if (lofiNext < t0) { lofiNext = t0 + 0.1; step = 0; }
    while (lofiNext < until) {
      const t = lofiNext + (step % 2 ? SWING : 0);
      const s = step % 8;
      if (s === 0) { bar++; if (bar % 8 === 0 && Math.random() < 0.6) prog = (prog + 1) % PROGRESSIONS.length; }
      const chord = PROGRESSIONS[prog][bar % 4], next = PROGRESSIONS[prog][(bar + 1) % 4];
      if (s === 0) {
        bass(t, chord[0], 0.34, BEAT * 1.7);
        chord.slice(1).forEach((m, k) => ep(t + k * rnd(0.012, 0.03), m, 0.13, BEAT * 3.4));
        kick(t, 0.55);
      }
      if (s === 4) { bass(t, chord[0] + (Math.random() < 0.3 ? 7 : 0), 0.3, BEAT * 1.4); kick(t, 0.5); }
      if (s === 3 && Math.random() < 0.4) kick(t, 0.35);
      if ((s === 3 || s === 5) && Math.random() < 0.3) chord.slice(1).forEach((m, k) => ep(t + k * 0.015, m, 0.07, BEAT * 0.8));
      if (s === 7 && Math.random() < 0.35) bass(t, next[0] - 1, 0.22, EIGHTH * 0.9);
      if (s === 2 || s === 6) snare(t, 0.22);
      if (Math.random() > 0.15) hat(t, s % 2 ? 0.05 : 0.09);
      if (s % 2 && Math.random() < 0.22) ep(t, pick(MELODY), 0.09, BEAT * 0.7);
      lofiNext += EIGHTH;
      step++;
    }
  }

  const ticks: Partial<Record<SoundId, (until: number) => void>> = {
    chatter: tickChatter, cups: tickCups, rain: tickRain, waves: tickWaves, lofi: tickLofi,
  };
  return {
    bus,
    tick(until) {
      const lv = levels();
      for (const id of SOUND_IDS) if (lv[id] > 0) ticks[id]?.(until);
    },
  };
}
