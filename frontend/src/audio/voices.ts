// Web Audio instruments. Every voice builds a few short-lived nodes, schedules its envelope at
// time `t`, stops its sources after the release and disconnects itself when done.

import { karplusStrong } from "./buffers";
import { centsToRatio, mtof } from "./theory";
import type { Rng } from "./theory";

export interface Kit {
  ctx: BaseAudioContext;
  /** 4 s of white noise shared by every noisy voice. */
  noise: AudioBuffer;
  rng: Rng;
}

export interface Note {
  t: number;
  midi: number;
  vel: number;
  /** Seconds the key is held. */
  dur: number;
  /** Detune in cents. */
  cents: number;
}

// ---------------------------------------------------------------------------------------------
// Helpers

export function gainNode(
  ctx: BaseAudioContext,
  dest: AudioNode | AudioParam | null,
  value = 0,
): GainNode {
  const g = ctx.createGain();
  g.gain.value = value;
  if (dest instanceof AudioNode) g.connect(dest);
  else if (dest) g.connect(dest);
  return g;
}

/** Freezes a param at its current value from `t` on, so new automation starts without a jump. */
export function holdAt(param: AudioParam, t: number): void {
  if (typeof param.cancelAndHoldAtTime === "function") {
    param.cancelAndHoldAtTime(t);
  } else {
    const v = param.value;
    param.cancelScheduledValues(t);
    param.setValueAtTime(v, t);
  }
}

export function biquad(
  ctx: BaseAudioContext,
  type: BiquadFilterType,
  frequency: number,
  q = 0.7,
  gain = 0,
): BiquadFilterNode {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = frequency;
  f.Q.value = q;
  f.gain.value = gain;
  return f;
}

export function osc(
  ctx: BaseAudioContext,
  type: OscillatorType,
  freq: number,
  cents = 0,
): OscillatorNode {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.value = freq;
  o.detune.value = cents;
  return o;
}

/** Stereo panner when available, otherwise a pass-through gain. */
export function panner(ctx: BaseAudioContext, pan: number): AudioNode & { pan?: AudioParam } {
  if (typeof ctx.createStereoPanner === "function") {
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    return p;
  }
  return ctx.createGain();
}

/** Starts and stops sources, and disconnects `cleanup` nodes once the last one has ended. */
export function run(
  sources: AudioScheduledSourceNode[],
  start: number,
  stop: number,
  cleanup: AudioNode[],
): void {
  for (const s of sources) {
    s.start(start);
    s.stop(stop);
  }
  const last = sources[sources.length - 1];
  if (last) {
    last.onended = () => {
      for (const n of [...sources, ...cleanup]) n.disconnect();
    };
  }
}

/** A noise source starting at a random point of the shared noise buffer. */
export function noiseSource(kit: Kit, t: number, stop: number, rate = 1): AudioBufferSourceNode {
  const src = kit.ctx.createBufferSource();
  src.buffer = kit.noise;
  src.playbackRate.value = rate;
  const offset = kit.rng() * Math.max(0, kit.noise.duration - (stop - t) * rate - 0.05);
  src.start(t, offset);
  src.stop(stop);
  return src;
}

/** Percussive envelope: fast attack to `peak`, exponential decay with time constant `tc`. */
function hit(g: AudioParam, t: number, peak: number, attack: number, tc: number): void {
  g.setValueAtTime(0, t);
  g.linearRampToValueAtTime(peak, t + attack);
  g.setTargetAtTime(0, t + attack, tc);
}

/** Pitched noise or oscillator hit, the shape most drums and clicks share. */
function noiseHit(
  kit: Kit,
  dest: AudioNode,
  t: number,
  o: {
    type: BiquadFilterType;
    freq: number;
    q?: number;
    peak: number;
    attack?: number;
    tc: number;
    rate?: number;
  },
): void {
  const len = o.tc * 7 + (o.attack ?? 0.001);
  const src = noiseSource(kit, t, t + len, o.rate ?? 1);
  const f = biquad(kit.ctx, o.type, o.freq, o.q ?? 0.7);
  const g = gainNode(kit.ctx, dest);
  hit(g.gain, t, o.peak, o.attack ?? 0.001, o.tc);
  src.connect(f).connect(g);
  src.onended = () => {
    src.disconnect();
    f.disconnect();
    g.disconnect();
  };
}

function toneHit(
  kit: Kit,
  dest: AudioNode,
  t: number,
  o: {
    type: OscillatorType;
    freq: number;
    endFreq?: number;
    sweep?: number;
    peak: number;
    attack?: number;
    tc: number;
  },
): void {
  const { ctx } = kit;
  const src = osc(ctx, o.type, o.freq);
  if (o.endFreq) {
    src.frequency.setValueAtTime(o.freq, t);
    src.frequency.exponentialRampToValueAtTime(o.endFreq, t + (o.sweep ?? 0.1));
  }
  const g = gainNode(ctx, dest);
  hit(g.gain, t, o.peak, o.attack ?? 0.002, o.tc);
  src.connect(g);
  run([src], t, t + o.tc * 7 + 0.01, [g]);
}

// ---------------------------------------------------------------------------------------------
// Pitched instruments

/** FM electric piano: 1:1 FM "bark" that mellows as it decays, plus a short tine ping. */
export function rhodes(kit: Kit, dest: AudioNode, n: Note): void {
  const { ctx } = kit;
  const f = mtof(n.midi);
  const peak = 0.13 * n.vel;
  const end = n.t + n.dur;
  const amp = gainNode(ctx, dest);
  amp.gain.setValueAtTime(0, n.t);
  amp.gain.linearRampToValueAtTime(peak, n.t + 0.006);
  amp.gain.setTargetAtTime(peak * 0.3, n.t + 0.006, 0.9);
  amp.gain.setTargetAtTime(0, end, 0.15);

  const car = osc(ctx, "sine", f, n.cents);
  const mod = osc(ctx, "sine", f, n.cents);
  const index = gainNode(ctx, car.frequency);
  index.gain.setValueAtTime(f * (0.6 + 1.2 * n.vel), n.t);
  index.gain.setTargetAtTime(f * 0.18, n.t, 0.35);
  mod.connect(index);

  const tine = osc(ctx, "sine", f * 4, n.cents);
  const tineGain = gainNode(ctx, amp);
  hit(tineGain.gain, n.t, 0.25 * n.vel, 0.002, 0.05);
  tine.connect(tineGain);

  car.connect(amp);
  run([mod, tine, car], n.t, end + 0.9, [index, tineGain, amp]);
}

/** Warm analogue-style pad: two detuned saws and a sub triangle, slow attack and release. */
export function pad(
  kit: Kit,
  dest: AudioNode,
  n: Note,
  attack = 0.6,
  release = 1.5,
  detune = 7,
): void {
  const { ctx } = kit;
  const f = mtof(n.midi);
  const peak = 0.045 * n.vel;
  const end = n.t + n.dur;
  const amp = gainNode(ctx, dest);
  amp.gain.setValueAtTime(0, n.t);
  amp.gain.linearRampToValueAtTime(peak, n.t + attack);
  amp.gain.setValueAtTime(peak, Math.max(n.t + attack, end));
  amp.gain.setTargetAtTime(0, Math.max(n.t + attack, end), release / 4);
  const a = osc(ctx, "sawtooth", f, n.cents - detune);
  const b = osc(ctx, "sawtooth", f, n.cents + detune);
  const sub = osc(ctx, "triangle", f / 2, n.cents);
  const subGain = gainNode(ctx, amp, 0.6);
  a.connect(amp);
  b.connect(amp);
  sub.connect(subGain);
  run([a, b, sub], n.t, Math.max(n.t + attack, end) + release + 0.1, [subGain, amp]);
}

/** Karplus-Strong plucked strings, rendered once per note and cached. */
export class PluckBank {
  private readonly cache = new Map<number, { buffer: AudioBuffer; rate: number }>();
  private readonly kit: Kit;

  constructor(kit: Kit) {
    this.kit = kit;
  }

  private get(midi: number): { buffer: AudioBuffer; rate: number } {
    const key = Math.round(midi);
    let hit = this.cache.get(key);
    if (!hit) {
      const { ctx, rng } = this.kit;
      const sr = ctx.sampleRate;
      const seconds = key < 52 ? 2.6 : 1.8;
      const p = karplusStrong(sr, mtof(key), seconds, rng, key < 52 ? 0.35 : 0.5, 0.996);
      const buffer = ctx.createBuffer(1, p.data.length, sr);
      buffer.getChannelData(0).set(p.data);
      hit = { buffer, rate: p.rate };
      this.cache.set(key, hit);
    }
    return hit;
  }

  /** A pluck plus a quieter, slightly sharper double 12 ms later: the "detuned" chorus. */
  play(dest: AudioNode, n: Note): void {
    const { ctx } = this.kit;
    const { buffer, rate } = this.get(n.midi);
    const end = n.t + n.dur;
    const stop = Math.min(n.t + buffer.duration / rate, end + 0.4);
    const amp = gainNode(ctx, dest);
    amp.gain.setValueAtTime(0.32 * n.vel, n.t);
    amp.gain.setTargetAtTime(0, end, 0.09);
    const a = ctx.createBufferSource();
    a.buffer = buffer;
    a.playbackRate.value = rate * centsToRatio(n.cents);
    const b = ctx.createBufferSource();
    b.buffer = buffer;
    b.playbackRate.value = rate * centsToRatio(n.cents + 9);
    const bGain = gainNode(ctx, amp, 0.45);
    a.connect(amp);
    b.connect(bGain);
    a.start(n.t);
    a.stop(stop);
    run([b], n.t + 0.012, stop + 0.012, [a, bGain, amp]);
  }
}

/** Marimba: fundamental plus the bar's tuned 4th partial and a mallet tick. */
export function marimba(kit: Kit, dest: AudioNode, n: Note): void {
  const { ctx } = kit;
  const f = mtof(n.midi);
  const decay = 0.12 + 0.25 * Math.max(0, Math.min(1, (84 - n.midi) / 36));
  const amp = gainNode(ctx, dest);
  hit(amp.gain, n.t, 0.2 * n.vel, 0.002, decay);
  const fund = osc(ctx, "sine", f, n.cents);
  fund.connect(amp);
  const p4 = osc(ctx, "sine", f * 3.93, n.cents);
  const p4Gain = gainNode(ctx, amp);
  hit(p4Gain.gain, n.t, 0.35, 0.001, 0.035);
  p4.connect(p4Gain);
  const tick = osc(ctx, "sine", f * 9.2, n.cents);
  const tickGain = gainNode(ctx, amp);
  hit(tickGain.gain, n.t, 0.12, 0.0005, 0.008);
  tick.connect(tickGain);
  run([p4, tick, fund], n.t, n.t + decay * 7, [p4Gain, tickGain, amp]);
}

/** Two-operator FM bell. `ratio` 3.5 is glassy, 2 is warmer, 1.4 is a vibraphone-ish chime. */
export function bell(
  kit: Kit,
  dest: AudioNode,
  n: Note,
  o: { ratio?: number; index?: number; decay?: number; peak?: number } = {},
): void {
  const { ctx } = kit;
  const f = mtof(n.midi);
  const ratio = o.ratio ?? 3.5;
  const decay = o.decay ?? 1.2;
  const amp = gainNode(ctx, dest);
  hit(amp.gain, n.t, (o.peak ?? 0.12) * n.vel, 0.003, decay / 4);
  const car = osc(ctx, "sine", f, n.cents);
  const mod = osc(ctx, "sine", f * ratio, n.cents);
  const index = gainNode(ctx, car.frequency);
  index.gain.setValueAtTime(f * ratio * (o.index ?? 1.5) * (0.5 + n.vel * 0.5), n.t);
  index.gain.setTargetAtTime(0, n.t, decay / 6);
  mod.connect(index);
  car.connect(amp);
  run([mod, car], n.t, n.t + decay + 0.1, [index, amp]);
}

/** Soft glassy tone for slow arpeggios: triangle with a quiet octave sine. */
export function glass(kit: Kit, dest: AudioNode, n: Note): void {
  const { ctx } = kit;
  const f = mtof(n.midi);
  const amp = gainNode(ctx, dest);
  hit(amp.gain, n.t, 0.09 * n.vel, 0.012, 0.32);
  const a = osc(ctx, "triangle", f, n.cents);
  const b = osc(ctx, "sine", f * 2, n.cents + 3);
  const bGain = gainNode(ctx, amp, 0.3);
  a.connect(amp);
  b.connect(bGain);
  run([b, a], n.t, n.t + 2.4, [bGain, amp]);
}

/** Soft chiptune pulse for the boot theme: a square wave through a closing lowpass. */
export function chip(kit: Kit, dest: AudioNode, n: Note): void {
  const { ctx } = kit;
  const f = mtof(n.midi);
  const amp = gainNode(ctx, dest);
  hit(amp.gain, n.t, 0.035 * n.vel, 0.004, 0.22);
  const sq = osc(ctx, "square", f, n.cents);
  const lp = biquad(ctx, "lowpass", f * 6, 0.5);
  lp.frequency.setValueAtTime(f * 6, n.t);
  lp.frequency.setTargetAtTime(f * 2, n.t, 0.12);
  sq.connect(lp).connect(amp);
  run([sq], n.t, n.t + 1.6, [lp, amp]);
}

/** Round bass: sine with a little triangle for definition on small speakers. */
export function bass(kit: Kit, dest: AudioNode, n: Note, peak = 0.32): void {
  const { ctx } = kit;
  const f = mtof(n.midi);
  const end = n.t + n.dur;
  const amp = gainNode(ctx, dest);
  amp.gain.setValueAtTime(0, n.t);
  amp.gain.linearRampToValueAtTime(peak * n.vel, n.t + 0.01);
  amp.gain.setTargetAtTime(peak * n.vel * 0.65, n.t + 0.01, 0.25);
  amp.gain.setTargetAtTime(0, end, 0.06);
  const a = osc(ctx, "sine", f, n.cents);
  const b = osc(ctx, "triangle", f, n.cents);
  const bGain = gainNode(ctx, amp, 0.3);
  a.connect(amp);
  b.connect(bGain);
  run([b, a], n.t, end + 0.4, [bGain, amp]);
}

/** Metallic raindrop: a high ping with an inharmonic overtone. */
export function tink(kit: Kit, dest: AudioNode, n: Note): void {
  const { ctx, rng } = kit;
  const f = mtof(n.midi);
  const decay = 0.03 + rng() * 0.12;
  const pan = panner(ctx, rng() * 1.4 - 0.7);
  pan.connect(dest);
  const amp = gainNode(ctx, pan);
  hit(amp.gain, n.t, 0.05 * n.vel, 0.001, decay);
  const a = osc(ctx, "sine", f);
  const b = osc(ctx, "sine", f * 2.76);
  const bGain = gainNode(ctx, amp, 0.4);
  a.connect(amp);
  b.connect(bGain);
  run([b, a], n.t, n.t + decay * 7, [bGain, amp, pan]);
}

// ---------------------------------------------------------------------------------------------
// Drums

export function kick(kit: Kit, dest: AudioNode, t: number, vel: number): void {
  toneHit(kit, dest, t, {
    type: "sine",
    freq: 140,
    endFreq: 46,
    sweep: 0.09,
    peak: 0.85 * vel,
    attack: 0.003,
    tc: 0.11,
  });
}

export function snare(kit: Kit, dest: AudioNode, t: number, vel: number): void {
  noiseHit(kit, dest, t, { type: "bandpass", freq: 1900, q: 0.8, peak: 0.4 * vel, tc: 0.07 });
  toneHit(kit, dest, t, {
    type: "triangle",
    freq: 190,
    endFreq: 160,
    sweep: 0.05,
    peak: 0.25 * vel,
    tc: 0.04,
  });
}

export function brush(kit: Kit, dest: AudioNode, t: number, vel: number): void {
  noiseHit(kit, dest, t, {
    type: "bandpass",
    freq: 3000,
    q: 0.5,
    peak: 0.22 * vel,
    attack: 0.014,
    tc: 0.09,
  });
}

export function rim(kit: Kit, dest: AudioNode, t: number, vel: number): void {
  toneHit(kit, dest, t, {
    type: "triangle",
    freq: 820,
    peak: 0.22 * vel,
    attack: 0.0008,
    tc: 0.012,
  });
  noiseHit(kit, dest, t, { type: "highpass", freq: 4000, peak: 0.08 * vel, tc: 0.006 });
}

export function clap(kit: Kit, dest: AudioNode, t: number, vel: number): void {
  for (const [dt, peak, tc] of [
    [0, 0.25, 0.008],
    [0.011, 0.22, 0.008],
    [0.023, 0.3, 0.09],
  ] as const) {
    noiseHit(kit, dest, t + dt, { type: "bandpass", freq: 1300, q: 1.2, peak: peak * vel, tc });
  }
}

export function hat(kit: Kit, dest: AudioNode, t: number, vel: number, open = false): void {
  noiseHit(kit, dest, t, {
    type: "highpass",
    freq: 7000,
    peak: 0.13 * vel,
    tc: open ? 0.11 : 0.022,
  });
}

export function shaker(kit: Kit, dest: AudioNode, t: number, vel: number): void {
  noiseHit(kit, dest, t, {
    type: "bandpass",
    freq: 6000,
    q: 1,
    peak: 0.1 * vel,
    attack: 0.012,
    tc: 0.035,
  });
}

// ---------------------------------------------------------------------------------------------
// Textures

/** Espresso machine: a steam hiss that swells and wanders, with a low gurgle underneath. */
export function espresso(kit: Kit, dest: AudioNode, t: number, vel: number, dur: number): void {
  const { ctx, rng } = kit;
  const end = t + dur;
  const steam = noiseSource(kit, t, end + 1.2);
  const bp = biquad(ctx, "bandpass", 2600, 2.2);
  for (let k = 1; k <= 6; k++) {
    bp.frequency.linearRampToValueAtTime(2400 + rng() * 2400, t + (dur * k) / 6);
  }
  const hiss = gainNode(ctx, dest);
  hiss.gain.setValueAtTime(0, t);
  hiss.gain.linearRampToValueAtTime(0.05 * vel, t + 0.5);
  hiss.gain.setTargetAtTime(0, end, 0.3);
  steam.connect(bp).connect(hiss);

  const water = noiseSource(kit, t, end + 1.2, 0.5);
  const lp = biquad(ctx, "lowpass", 420, 4);
  const gurgle = gainNode(ctx, dest);
  gurgle.gain.setValueAtTime(0, t);
  gurgle.gain.linearRampToValueAtTime(0.06 * vel, t + 0.8);
  gurgle.gain.setTargetAtTime(0, end - 0.5, 0.4);
  const wobble = osc(ctx, "sine", 7 + rng() * 4);
  const depth = gainNode(ctx, gurgle.gain, 0.04 * vel);
  wobble.connect(depth);
  water.connect(lp).connect(gurgle);
  run([wobble], t, end + 1.2, [depth]);
  water.onended = () => {
    for (const node of [steam, bp, hiss, water, lp, gurgle]) node.disconnect();
  };
}
