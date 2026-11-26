// Sound effects. Musical ones are pitched to the major pentatonic that fits the current stage's
// key (see sfxKeyRoot), so a purchase never clashes with the chord that is playing.

import { pentatonic } from "./theory";
import { bell, biquad, gainNode, noiseSource, osc, panner, run } from "./voices";
import type { Kit } from "./voices";

export type SfxName =
  | "click"
  | "coin"
  | "buy"
  | "hire"
  | "stage"
  | "milestone"
  | "bounce"
  | "recover"
  | "tick"
  | "meow"
  | "ring";

export interface PlayOptions {
  /** "click" only: chunkier mechanical-keyboard clack. */
  mech?: boolean;
  /** 0..1 extra gain for this one call (default 1). */
  volume?: number;
}

export interface SfxKit {
  kit: Kit;
  out: AudioNode;
  /** Reverb send. */
  send: AudioNode;
  /** MIDI root of the current key's major pentatonic, around C5. */
  root: number;
}

interface SfxDef {
  play(s: SfxKit, t: number, vol: number, opts: PlayOptions): void;
  /** How much and for how long the music ducks. */
  duck: [depth: number, hold: number];
  /** Minimum seconds between two plays; extra calls are dropped. */
  minGap: number;
}

/**
 * Per-sound output: gain -> panner -> sfx bus, plus an optional reverb send. Disconnected again
 * once the sound is over (`life` seconds after `t`).
 */
function voiceOut(s: SfxKit, t: number, life: number, vol: number, wet: number, pan = 0): GainNode {
  const { ctx } = s.kit;
  const p = panner(ctx, pan);
  p.connect(s.out);
  const send = wet > 0 ? gainNode(ctx, s.send, wet) : null;
  if (send) p.connect(send);
  const g = gainNode(ctx, p, vol);
  const ms = Math.max(0, (t - ctx.currentTime + life) * 1000);
  setTimeout(() => {
    g.disconnect();
    p.disconnect();
    send?.disconnect();
  }, ms);
  return g;
}

function noiseBurst(
  s: SfxKit,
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
  const { ctx } = s.kit;
  const attack = o.attack ?? 0.0008;
  const src = noiseSource(s.kit, t, t + attack + o.tc * 7, o.rate ?? 1);
  const f = biquad(ctx, o.type, o.freq, o.q ?? 0.7);
  const g = gainNode(ctx, dest);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(o.peak, t + attack);
  g.gain.setTargetAtTime(0, t + attack, o.tc);
  src.connect(f).connect(g);
  src.onended = () => {
    src.disconnect();
    f.disconnect();
    g.disconnect();
  };
}

function blip(
  s: SfxKit,
  dest: AudioNode,
  t: number,
  o: {
    type: OscillatorType;
    freq: number;
    to?: number;
    sweep?: number;
    peak: number;
    attack?: number;
    tc: number;
  },
): void {
  const { ctx } = s.kit;
  const src = osc(ctx, o.type, o.freq);
  if (o.to) {
    src.frequency.setValueAtTime(o.freq, t);
    src.frequency.exponentialRampToValueAtTime(o.to, t + (o.sweep ?? 0.05));
  }
  const g = gainNode(ctx, dest);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(o.peak, t + (o.attack ?? 0.001));
  g.gain.setTargetAtTime(0, t + (o.attack ?? 0.001), o.tc);
  src.connect(g);
  run([src], t, t + (o.attack ?? 0.001) + o.tc * 7, [g]);
}

const note = (t: number, midi: number, vel: number) => ({ t, midi, vel, dur: 0, cents: 0 });

// ---------------------------------------------------------------------------------------------

/** Keyboard clack: a filtered-noise key-top tick plus a short body "thock". */
function click(s: SfxKit, t: number, vol: number, opts: PlayOptions): void {
  const { rng } = s.kit;
  const mech = opts.mech === true;
  const pitch = 0.88 + rng() * 0.24;
  const out = voiceOut(s, t, 0.3, vol, 0, (rng() - 0.5) * 0.3);
  noiseBurst(s, out, t, {
    type: "bandpass",
    freq: (mech ? 2600 : 3800) * pitch,
    q: mech ? 1.3 : 0.9,
    peak: mech ? 0.24 : 0.17,
    tc: mech ? 0.011 : 0.007,
    rate: pitch,
  });
  blip(s, out, t, {
    type: "triangle",
    freq: (mech ? 210 : 430) * pitch,
    to: (mech ? 120 : 300) * pitch,
    sweep: 0.03,
    peak: mech ? 0.3 : 0.07,
    tc: mech ? 0.02 : 0.01,
  });
  if (mech) {
    // Bottom-out a moment later, then the faint ring of the spring.
    const t2 = t + 0.016 + rng() * 0.006;
    noiseBurst(s, out, t2, { type: "bandpass", freq: 1500 * pitch, q: 1.1, peak: 0.16, tc: 0.012 });
    blip(s, out, t2, { type: "sine", freq: 3100 * pitch, peak: 0.012, tc: 0.05 });
  }
}

/** Tiny UI tick for tabs and hovers. */
function tick(s: SfxKit, t: number, vol: number): void {
  const out = voiceOut(s, t, 0.2, vol, 0);
  blip(s, out, t, { type: "sine", freq: 2400 + s.kit.rng() * 200, peak: 0.045, tc: 0.006 });
  noiseBurst(s, out, t, { type: "highpass", freq: 5000, peak: 0.03, tc: 0.004 });
}

/** A coin landing: a small inharmonic tink and a softer bounce. */
function coin(s: SfxKit, t: number, vol: number): void {
  const { rng } = s.kit;
  const out = voiceOut(s, t, 1.0, vol, 0.15, (rng() - 0.5) * 0.5);
  const midi = pentatonic(s.root + 12, Math.floor(rng() * 5));
  for (const [dt, v] of [
    [0, 1],
    [0.07 + rng() * 0.02, 0.35],
  ] as const) {
    bell(s.kit, out, note(t + dt, midi, v), { ratio: 2.76, index: 0.6, decay: 0.35, peak: 0.1 });
  }
  noiseBurst(s, out, t, { type: "highpass", freq: 6000, peak: 0.04, tc: 0.004 });
}

/** Purchase: three quick rising bell notes and a little shimmer. */
function buy(s: SfxKit, t: number, vol: number): void {
  const out = voiceOut(s, t, 1.6, vol, 0.25);
  [2, 3, 5].forEach((idx, i) => {
    const last = i === 2;
    bell(s.kit, out, note(t + i * 0.07, pentatonic(s.root, idx), last ? 0.9 : 0.7), {
      ratio: 2,
      index: 1.2,
      decay: last ? 0.9 : 0.35,
      peak: 0.13,
    });
  });
  noiseBurst(s, out, t + 0.14, {
    type: "highpass",
    freq: 7000,
    peak: 0.03,
    attack: 0.02,
    tc: 0.06,
  });
}

/** Hire: a friendly two-note chime, up a fourth. */
function hire(s: SfxKit, t: number, vol: number): void {
  const out = voiceOut(s, t, 2.2, vol, 0.35);
  bell(s.kit, out, note(t, pentatonic(s.root, 3) - 12, 0.8), {
    ratio: 1.4,
    index: 1,
    decay: 1.2,
    peak: 0.14,
  });
  bell(s.kit, out, note(t + 0.15, s.root, 0.9), { ratio: 1.4, index: 1, decay: 1.6, peak: 0.14 });
}

/** Moving day (~2 s): a whoosh, a swelling pad, a rising arpeggio and a bright landing chord. */
function stage(s: SfxKit, t: number, vol: number): void {
  const { ctx } = s.kit;
  const out = voiceOut(s, t, 3.6, vol, 0.4);

  // Whoosh: noise swept upward.
  const whoosh = noiseSource(s.kit, t, t + 1.2);
  const bp = biquad(ctx, "bandpass", 300, 1.5);
  bp.frequency.setValueAtTime(300, t);
  bp.frequency.exponentialRampToValueAtTime(2800, t + 0.85);
  const wg = gainNode(ctx, out);
  wg.gain.setValueAtTime(0, t);
  wg.gain.linearRampToValueAtTime(0.05, t + 0.6);
  wg.gain.setTargetAtTime(0, t + 0.85, 0.08);
  whoosh.connect(bp).connect(wg);
  whoosh.onended = () => [whoosh, bp, wg].forEach((n) => n.disconnect());

  // Pad swell under everything.
  const lp = biquad(ctx, "lowpass", 400, 1.2);
  lp.frequency.setValueAtTime(400, t);
  lp.frequency.exponentialRampToValueAtTime(3000, t + 1.1);
  lp.frequency.exponentialRampToValueAtTime(1200, t + 2.2);
  const padAmp = gainNode(ctx, out);
  lp.connect(padAmp);
  padAmp.gain.setValueAtTime(0, t);
  padAmp.gain.linearRampToValueAtTime(0.035, t + 0.6);
  padAmp.gain.setValueAtTime(0.035, t + 1.5);
  padAmp.gain.setTargetAtTime(0, t + 1.5, 0.25);
  const padOscs = [0, 4, 7, 14].flatMap((iv) =>
    [-8, 8].map((c) => {
      const o = osc(ctx, "sawtooth", 440 * Math.pow(2, (s.root - 12 + iv - 69) / 12), c);
      o.connect(lp);
      return o;
    }),
  );
  run(padOscs, t, t + 2.8, [lp, padAmp]);

  // Rising arpeggio, then a three-note landing chord.
  for (let i = 0; i < 8; i++) {
    bell(s.kit, out, note(t + i * 0.09, pentatonic(s.root - 12, i + 2), 0.5 + i * 0.05), {
      ratio: 2,
      index: 1,
      decay: 0.5,
      peak: 0.09,
    });
  }
  for (const idx of [5, 7, 10]) {
    bell(s.kit, out, note(t + 0.9, pentatonic(s.root - 12, idx), 0.85), {
      ratio: 3.5,
      index: 0.8,
      decay: 1.6,
      peak: 0.08,
    });
  }
  blip(s, out, t + 0.9, { type: "sine", freq: 90, to: 50, sweep: 0.2, peak: 0.25, tc: 0.12 });
  noiseBurst(s, out, t + 0.9, {
    type: "highpass",
    freq: 6500,
    peak: 0.025,
    attack: 0.15,
    tc: 0.25,
  });
}

/** Milestone: a quick celebratory arpeggio with a sparkle on top. */
function milestone(s: SfxKit, t: number, vol: number): void {
  const out = voiceOut(s, t, 2.4, vol, 0.35);
  const steps = [0, 2, 3, 5, 7, 8, 10];
  steps.forEach((idx, i) => {
    const midi = pentatonic(s.root - 12, idx);
    const at = t + i * 0.06;
    const last = i === steps.length - 1;
    bell(s.kit, out, note(at, midi, 0.6 + i * 0.05), {
      ratio: 3.5,
      index: 0.9,
      decay: last ? 1.4 : 0.5,
      peak: 0.1,
    });
    blip(s, out, at, {
      type: "triangle",
      freq: 440 * Math.pow(2, (midi - 12 - 69) / 12),
      peak: 0.04,
      tc: 0.12,
    });
  });
  for (let i = 0; i < 4; i++) {
    const at = t + 0.45 + i * 0.07 + s.kit.rng() * 0.03;
    bell(s.kit, out, note(at, pentatonic(s.root + 12, Math.floor(s.kit.rng() * 5)), 0.4), {
      ratio: 2.76,
      index: 0.5,
      decay: 0.4,
      peak: 0.06,
    });
  }
}

/** Payroll bounced: two low, muted notes sliding down, like the power sagging. */
function bounce(s: SfxKit, t: number, vol: number): void {
  const { ctx } = s.kit;
  const out = voiceOut(s, t, 2.0, vol, 0.2);
  const base = 45 + ((s.root - 45 + 120) % 12); // root pitch class in the A2..G#3 octave
  const tone = (start: number, end: number, from: number, to: number, peak: number) => {
    const f0 = 440 * Math.pow(2, (from - 69) / 12);
    const f1 = 440 * Math.pow(2, (to - 69) / 12);
    const lp = biquad(ctx, "lowpass", 300, 4);
    lp.frequency.setValueAtTime(300, start);
    lp.frequency.linearRampToValueAtTime(1000, start + 0.08);
    lp.frequency.setTargetAtTime(220, start + 0.1, (end - start) / 3);
    const amp = gainNode(ctx, out);
    amp.gain.setValueAtTime(0, start);
    amp.gain.linearRampToValueAtTime(peak, start + 0.03);
    amp.gain.setValueAtTime(peak, end - 0.12);
    amp.gain.linearRampToValueAtTime(0, end);
    lp.connect(amp);
    const oscs = (["sawtooth", "square"] as const).map((type, i) => {
      const o = osc(ctx, type, f0, i === 0 ? -8 : 8);
      o.frequency.setValueAtTime(f0, start);
      if (to !== from) o.frequency.exponentialRampToValueAtTime(f1, end);
      o.connect(lp);
      return o;
    });
    const sub = osc(ctx, "sine", f0 / 2);
    sub.frequency.setValueAtTime(f0 / 2, start);
    if (to !== from) sub.frequency.exponentialRampToValueAtTime(f1 / 2, end);
    const subGain = gainNode(ctx, amp, 0.8);
    sub.connect(subGain);
    run([...oscs, sub], start, end + 0.05, [lp, amp, subGain]);
  };
  tone(t, t + 0.32, base, base - 1, 0.07);
  tone(t + 0.4, t + 1.35, base - 3, base - 8, 0.08);
}

/** Lights back on: relay clicks, a mains hum spinning up, and a soft chord as it settles. */
function recover(s: SfxKit, t: number, vol: number): void {
  const { ctx } = s.kit;
  const out = voiceOut(s, t, 3.0, vol, 0.25);
  noiseBurst(s, out, t, { type: "bandpass", freq: 1200, q: 1.5, peak: 0.18, tc: 0.006 });
  noiseBurst(s, out, t + 0.12, { type: "bandpass", freq: 1500, q: 1.5, peak: 0.12, tc: 0.006 });

  const lp = biquad(ctx, "lowpass", 120, 2);
  lp.frequency.setValueAtTime(120, t);
  lp.frequency.exponentialRampToValueAtTime(1400, t + 1.2);
  const amp = gainNode(ctx, out);
  amp.gain.setValueAtTime(0, t);
  amp.gain.linearRampToValueAtTime(0.06, t + 1);
  amp.gain.setTargetAtTime(0, t + 1.1, 0.2);
  lp.connect(amp);
  const hum = [1, 2].map((mult, i) => {
    const o = osc(ctx, "sawtooth", 50 * mult, i ? 5 : 0);
    o.frequency.setValueAtTime(48 * mult, t);
    o.frequency.exponentialRampToValueAtTime(60 * mult, t + 1);
    o.connect(lp);
    return o;
  });
  run(hum, t, t + 2.2, [lp, amp]);

  for (const [dt, idx] of [
    [1.05, 0],
    [1.1, 2],
    [1.15, 5],
  ] as const) {
    bell(s.kit, out, note(t + dt, pentatonic(s.root - 12, idx), 0.7), {
      ratio: 2,
      index: 0.8,
      decay: 1.3,
      peak: 0.08,
    });
  }
}

/** The cat, petted: a sawtooth sliding up then down through a "mee-ow" vowel sweep. */
function meow(s: SfxKit, t: number, vol: number): void {
  const { ctx, rng } = s.kit;
  const out = voiceOut(s, t, 1.0, vol, 0.12, 0.15);
  const p = 0.9 + rng() * 0.25;
  const end = t + 0.6;
  const o = osc(ctx, "sawtooth", 480 * p);
  o.frequency.setValueAtTime(480 * p, t);
  o.frequency.linearRampToValueAtTime(780 * p, t + 0.2);
  o.frequency.exponentialRampToValueAtTime(400 * p, end);
  const lfo = osc(ctx, "sine", 6);
  const depth = gainNode(ctx, o.frequency, 10 * p);
  lfo.connect(depth);
  const vowel = biquad(ctx, "bandpass", 800, 2.5);
  vowel.frequency.setValueAtTime(700, t);
  vowel.frequency.linearRampToValueAtTime(2000, t + 0.22);
  vowel.frequency.exponentialRampToValueAtTime(850, end);
  const amp = gainNode(ctx, out);
  amp.gain.setValueAtTime(0, t);
  amp.gain.linearRampToValueAtTime(0.16, t + 0.07);
  amp.gain.setValueAtTime(0.16, end - 0.2);
  amp.gain.linearRampToValueAtTime(0, end);
  o.connect(vowel).connect(amp);
  run([lfo, o], t, end + 0.05, [depth, vowel, amp]);
}

/** An old desk phone: two bursts of a fast trill between two tones. */
function ring(s: SfxKit, t: number, vol: number): void {
  const { ctx } = s.kit;
  const out = voiceOut(s, t, 1.4, vol, 0.08, -0.2);
  for (const start of [t, t + 0.55]) {
    const end = start + 0.38;
    const o = osc(ctx, "square", 1300);
    for (let k = 0; k * 0.025 < 0.38; k++)
      o.frequency.setValueAtTime(k % 2 ? 1600 : 1300, start + k * 0.025);
    const lp = biquad(ctx, "lowpass", 2600, 0.7);
    const amp = gainNode(ctx, out);
    amp.gain.setValueAtTime(0, start);
    amp.gain.linearRampToValueAtTime(0.05, start + 0.01);
    amp.gain.setValueAtTime(0.05, end - 0.03);
    amp.gain.linearRampToValueAtTime(0, end);
    o.connect(lp).connect(amp);
    run([o], start, end + 0.02, [lp, amp]);
  }
}

export const SFX: Record<SfxName, SfxDef> = {
  click: { play: click, duck: [0, 0], minGap: 0.02 },
  tick: { play: (s, t, v) => tick(s, t, v), duck: [0, 0], minGap: 0.03 },
  coin: { play: (s, t, v) => coin(s, t, v), duck: [0.1, 0.1], minGap: 0.035 },
  buy: { play: (s, t, v) => buy(s, t, v), duck: [0.3, 0.35], minGap: 0.06 },
  hire: { play: (s, t, v) => hire(s, t, v), duck: [0.3, 0.6], minGap: 0.08 },
  stage: { play: (s, t, v) => stage(s, t, v), duck: [0.6, 2], minGap: 0.5 },
  milestone: { play: (s, t, v) => milestone(s, t, v), duck: [0.45, 1.1], minGap: 0.3 },
  bounce: { play: (s, t, v) => bounce(s, t, v), duck: [0.4, 1.2], minGap: 0.5 },
  recover: { play: (s, t, v) => recover(s, t, v), duck: [0.3, 1.4], minGap: 0.5 },
  meow: { play: (s, t, v) => meow(s, t, v), duck: [0.25, 0.5], minGap: 0.5 },
  ring: { play: (s, t, v) => ring(s, t, v), duck: [0.3, 1], minGap: 1 },
};
