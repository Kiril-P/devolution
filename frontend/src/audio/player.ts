// A StagePlayer owns one stage's loop: its composer, its mixer buses, its background beds and
// its share of the lookahead scheduler. Players crossfade by fading their `out` gain.

import { BEAT_VOICES, Composer, STEPS_PER_BAR } from "./stages";
import type { BarPlan, NoteEvent, StageSpec, VoiceName } from "./stages";
import { StepClock, equalPowerCurve, stepDuration, swingOffset } from "./timing";
import {
  PluckBank,
  bass,
  bell,
  biquad,
  brush,
  chip,
  clap,
  espresso,
  gainNode,
  glass,
  hat,
  holdAt,
  kick,
  marimba,
  osc,
  pad,
  panner,
  rhodes,
  rim,
  shaker,
  snare,
  tink,
} from "./voices";
import type { Kit, Note } from "./voices";

export type BedName = "crackle" | "rain" | "metalRain" | "brown" | "pink";

/** What a player needs from the engine. */
export interface EngineLink {
  kit: Kit;
  plucks: PluckBank;
  musicDry: AudioNode;
  musicWet: AudioNode;
  bed(name: BedName): AudioBuffer;
  quiet(): boolean;
  /** Cents applied to every newly started pitched note (quiet mode sags the pitch). */
  detune(): number;
}

/** Fades a gain param from its current value to `to` over `seconds` with an equal-power curve. */
export function fadeParam(param: AudioParam, to: number, start: number, seconds: number): void {
  const from = param.value;
  try {
    holdAt(param, start);
    const curve =
      to >= from
        ? equalPowerCurve(48, "in", to - from).map((v) => from + v)
        : equalPowerCurve(48, "out", from - to).map((v) => to + v);
    param.setValueCurveAtTime(curve, start, seconds);
  } catch {
    // Overlapping automation (e.g. a fade-out during a fade-in without cancelAndHoldAtTime).
    try {
      param.cancelScheduledValues(0);
      param.setValueAtTime(from, start);
      param.linearRampToValueAtTime(to, start + seconds);
    } catch {
      param.value = to;
    }
  }
}

interface BusOpts {
  gain?: number;
  /** Reverb send level. */
  wet?: number;
  lp?: number;
  hp?: number;
  /** Peaking EQ: [frequency, gain dB, Q]. */
  peak?: [number, number, number];
  pan?: number;
  /** Insert a gain that 'pump' events dip (sidechain feel). */
  pump?: boolean;
}

interface Bus {
  input: GainNode;
  lp?: BiquadFilterNode;
  pan?: AudioParam;
  level: GainNode;
}

type BusName =
  | "keys"
  | "pad"
  | "pluck"
  | "marimba"
  | "bell"
  | "glass"
  | "chip"
  | "bass"
  | "drums"
  | "tink"
  | "fx";

interface Rig {
  buses: Partial<Record<BusName, Bus>>;
  /** Gain that 'pump' events dip on every beat (house sidechain feel). */
  pump?: AudioParam;
  padShape: [attack: number, release: number, detune: number];
  /** Continuous sources (beds, LFOs). */
  sources: AudioScheduledSourceNode[];
  /** Pitch params of continuous tones, for quiet-mode detune. */
  detunables: AudioParam[];
  nodes: AudioNode[];
}

const DRUM_VOICES: ReadonlySet<VoiceName> = new Set<VoiceName>([
  "kick",
  "snare",
  "brush",
  "rim",
  "clap",
  "hat",
  "ohat",
  "shaker",
]);

export class StagePlayer {
  readonly spec: StageSpec;
  readonly out: GainNode;
  private readonly send: GainNode;
  private readonly link: EngineLink;
  private readonly clock: StepClock;
  private readonly composer: Composer;
  private readonly rig: Rig;
  private plan: BarPlan | null = null;
  private planBar = -1;
  private buckets: NoteEvent[][] = [];
  /** Context time after which no new notes are scheduled. */
  endAt = Infinity;

  constructor(link: EngineLink, spec: StageSpec, start: number, seed: number, fadeIn: number) {
    const { ctx } = link.kit;
    this.link = link;
    this.spec = spec;
    this.out = gainNode(ctx, link.musicDry, 0);
    this.send = gainNode(ctx, link.musicWet, 0);
    this.clock = new StepClock(start, stepDuration(spec.bpm));
    this.composer = new Composer(spec, seed);
    this.rig = buildRig(link, spec, this.out, this.send, start);
    fadeParam(this.out.gain, 1, start, fadeIn);
    fadeParam(this.send.gain, 1, start, fadeIn);
  }

  /** Schedules every step that starts before `horizon`. Called by the engine's single timer. */
  pump(now: number, horizon: number): void {
    const stepDur = this.clock.stepDur;
    this.clock.advance(now, Math.min(horizon, this.endAt), (step, time) => {
      const bar = Math.floor(step / STEPS_PER_BAR);
      if (bar !== this.planBar || !this.plan) {
        this.plan = this.composer.next();
        this.planBar = bar;
        this.buckets = Array.from({ length: STEPS_PER_BAR }, () => []);
        for (const e of this.plan.events) this.buckets[e.step].push(e);
      }
      const s = step % STEPS_PER_BAR;
      const t = time + swingOffset(s, stepDur, this.spec.swing);
      const quiet = this.link.quiet();
      for (const e of this.buckets[s]) {
        if (quiet && BEAT_VOICES.has(e.voice)) continue;
        this.play(e, Math.max(now, t + (e.nudge ?? 0)), e.dur * stepDur);
      }
    });
  }

  private play(e: NoteEvent, t: number, dur: number): void {
    const { kit, plucks } = this.link;
    const r = this.rig;
    const jitter = (kit.rng() - 0.5) * 0.006;
    const at = t + Math.max(0, jitter);
    const note: Note = { t: at, midi: e.midi, vel: e.vel, dur, cents: this.link.detune() };
    if (DRUM_VOICES.has(e.voice)) {
      const d = r.buses.drums?.input;
      if (!d) return;
      switch (e.voice) {
        case "kick":
          return kick(kit, d, at, e.vel);
        case "snare":
          return snare(kit, d, at, e.vel);
        case "brush":
          return brush(kit, d, at, e.vel);
        case "rim":
          return rim(kit, d, at, e.vel);
        case "clap":
          return clap(kit, d, at, e.vel);
        case "hat":
          return hat(kit, d, at, e.vel);
        case "ohat":
          return hat(kit, d, at, e.vel, true);
        default:
          return shaker(kit, d, at, e.vel);
      }
    }
    const b = r.buses;
    switch (e.voice) {
      case "keys":
        if (b.keys) rhodes(kit, b.keys.input, note);
        return;
      case "pad":
        if (b.pad) pad(kit, b.pad.input, note, ...r.padShape);
        return;
      case "pluck":
        if (b.pluck)
          plucks.play(b.pluck.input, { ...note, cents: note.cents + (kit.rng() - 0.5) * 16 });
        return;
      case "marimba":
        if (b.marimba) marimba(kit, b.marimba.input, note);
        return;
      case "bell":
        if (b.bell)
          bell(kit, b.bell.input, note, { ratio: 3.5, index: 1.2, decay: 2.2, peak: 0.08 });
        return;
      case "glass":
        if (b.glass) glass(kit, b.glass.input, note);
        return;
      case "chip":
        if (b.chip) chip(kit, b.chip.input, note);
        return;
      case "bass":
        if (b.bass) bass(kit, b.bass.input, note);
        return;
      case "sub":
        if (b.bass) bass(kit, b.bass.input, note, 0.26);
        return;
      case "tink":
        if (b.tink) tink(kit, b.tink.input, note);
        return;
      case "espresso":
        if (b.fx) espresso(kit, b.fx.input, at, e.vel, dur);
        return;
      case "pump":
        if (r.pump) {
          r.pump.setTargetAtTime(0.5, at, 0.008);
          r.pump.setTargetAtTime(1, at + 0.03, 0.12);
        }
        return;
    }
  }

  /** Quiet-mode pitch sag for continuous tones (hum). New notes read `link.detune()` instead. */
  setDetune(cents: number, now: number): void {
    for (const p of this.rig.detunables) p.setTargetAtTime(cents, now, 0.4);
  }

  fadeOut(now: number, seconds: number): void {
    this.endAt = now + seconds;
    fadeParam(this.out.gain, 0, now, seconds);
    fadeParam(this.send.gain, 0, now, seconds);
    for (const s of this.rig.sources) {
      try {
        s.stop(this.endAt + 0.1);
      } catch {
        // Already stopped.
      }
    }
  }

  dispose(): void {
    for (const s of this.rig.sources) {
      try {
        s.stop();
      } catch {
        // Already stopped.
      }
    }
    for (const n of [...this.rig.nodes, ...this.rig.sources, this.out, this.send]) n.disconnect();
  }
}

// ---------------------------------------------------------------------------------------------
// Per-stage mixing desks

function buildRig(
  link: EngineLink,
  spec: StageSpec,
  out: GainNode,
  send: GainNode,
  start: number,
): Rig {
  const { ctx } = link.kit;
  const rig: Rig = { buses: {}, padShape: [0.6, 1.5, 7], sources: [], detunables: [], nodes: [] };

  /** input -> [highpass] -> [lowpass] -> [peaking] -> [pan] -> [pump] -> level -> stage fader. */
  const bus = (o: BusOpts): Bus => {
    const input = gainNode(ctx, null, 1);
    const chain: AudioNode[] = [input];
    let lp: BiquadFilterNode | undefined;
    let pan: AudioParam | undefined;
    if (o.hp) chain.push(biquad(ctx, "highpass", o.hp, 0.7));
    if (o.lp) chain.push((lp = biquad(ctx, "lowpass", o.lp, 0.7)));
    if (o.peak) chain.push(biquad(ctx, "peaking", o.peak[0], o.peak[2], o.peak[1]));
    if (o.pan !== undefined) {
      const p = panner(ctx, o.pan);
      pan = p.pan;
      chain.push(p);
    }
    if (o.pump) {
      const g = gainNode(ctx, null, 1);
      rig.pump = g.gain;
      chain.push(g);
    }
    const level = gainNode(ctx, out, o.gain ?? 1);
    chain.push(level);
    for (let i = 1; i < chain.length; i++) chain[i - 1].connect(chain[i]);
    rig.nodes.push(...chain);
    if (o.wet) {
      const wet = gainNode(ctx, send, o.wet);
      level.connect(wet);
      rig.nodes.push(wet);
    }
    return { input, lp, pan, level };
  };

  const lfo = (
    freq: number,
    depth: number,
    target: AudioParam | undefined,
    type: OscillatorType = "sine",
  ) => {
    if (!target) return;
    const o = osc(ctx, type, freq);
    const g = gainNode(ctx, target, depth);
    o.connect(g);
    o.start(start);
    rig.sources.push(o);
    rig.nodes.push(g);
  };

  const bed = (name: BedName, o: BusOpts, rate = 1) => {
    const b = bus(o);
    const src = ctx.createBufferSource();
    src.buffer = link.bed(name);
    src.loop = true;
    src.playbackRate.value = rate;
    src.connect(b.input);
    src.start(start, link.kit.rng() * src.buffer.duration);
    rig.sources.push(src);
    return b;
  };

  switch (spec.id) {
    case 1: {
      const keys = bus({ lp: 3200, wet: 0.35, pan: 0 });
      lfo(0.21, 0.3, keys.pan);
      rig.buses = {
        keys,
        bass: bus({ lp: 600, wet: 0.05 }),
        drums: bus({ lp: 5200, hp: 40, wet: 0.12, gain: 0.85 }),
      };
      bed("crackle", { hp: 600, gain: 0.05 });
      bed("rain", { lp: 3500, hp: 350, gain: 0.06, wet: 0.2 });
      break;
    }
    case 2: {
      const pluck = bus({ lp: 4200, hp: 90, wet: 0.3, pan: 0 });
      lfo(0.13, 0.2, pluck.pan);
      rig.buses = {
        pluck,
        bass: bus({ lp: 420, wet: 0.03, gain: 0.8 }),
        drums: bus({ lp: 4500, wet: 0.28, gain: 0.8 }),
        tink: bus({ hp: 1500, wet: 0.5 }),
      };
      bed("metalRain", { hp: 700, lp: 7000, gain: 0.07, wet: 0.15 });
      break;
    }
    case 3: {
      const padBus = bus({ lp: 1400, wet: 0.35, pump: true });
      lfo(0.07, 500, padBus.lp?.frequency);
      rig.padShape = [0.5, 1.4, 7];
      rig.buses = {
        pad: padBus,
        keys: bus({ lp: 2500, wet: 0.4, gain: 0.8 }),
        bass: bus({ lp: 300 }),
        drums: bus({ lp: 9000, hp: 30, wet: 0.12, gain: 0.7 }),
        fx: bus({ hp: 200, wet: 0.25, pan: 0.35 }),
      };
      bed("brown", { lp: 450, gain: 0.05 });
      break;
    }
    case 4: {
      const mar = bus({ hp: 200, peak: [900, -5, 1], wet: 0.45, pan: 0 });
      lfo(0.08, 0.25, mar.pan);
      rig.padShape = [0.8, 2, 6];
      rig.buses = {
        marimba: mar,
        pad: bus({ lp: 2600, gain: 0.5, wet: 0.4 }),
        bass: bus({ lp: 600, gain: 0.8 }),
        bell: bus({ hp: 400, wet: 0.6, gain: 0.7 }),
        drums: bus({ hp: 120, wet: 0.35, gain: 0.6 }),
      };
      bed("pink", { lp: 1100, hp: 150, gain: 0.02 });
      break;
    }
    case "boot": {
      // Night shift: a dark breathing pad, the chip arpeggio drifting left and right, a
      // muffled beat, rain on the window and a little crackle.
      const chipBus = bus({ lp: 3000, hp: 150, wet: 0.45, pan: 0 });
      lfo(0.09, 0.35, chipBus.pan);
      const padBus = bus({ lp: 1100, wet: 0.5, gain: 0.9 });
      lfo(0.05, 300, padBus.lp?.frequency);
      rig.padShape = [1.4, 3, 8];
      rig.buses = {
        chip: chipBus,
        pad: padBus,
        bass: bus({ lp: 400, gain: 0.8 }),
        drums: bus({ lp: 3500, hp: 50, wet: 0.15, gain: 0.55 }),
      };
      bed("rain", { lp: 3000, hp: 300, gain: 0.07, wet: 0.2 });
      bed("crackle", { hp: 800, gain: 0.03 });
      break;
    }
    default: {
      const padBus = bus({ lp: 900, wet: 0.6, gain: 1.1 });
      lfo(0.04, 400, padBus.lp?.frequency);
      const glassBus = bus({ lp: 5000, wet: 0.55, pan: 0 });
      lfo(0.11, 0.5, glassBus.pan);
      rig.padShape = [1.6, 3.5, 9];
      rig.buses = {
        pad: padBus,
        glass: glassBus,
        bass: bus({ lp: 220, gain: 0.9 }),
        bell: bus({ hp: 500, wet: 0.75, gain: 0.6 }),
      };
      // Distant hum: three slightly mistuned partials through a dark filter, slowly breathing.
      const humLp = biquad(ctx, "lowpass", 260, 0.7);
      const hum = gainNode(ctx, out, 0.05);
      humLp.connect(hum);
      lfo(0.05, 0.015, hum.gain);
      for (const [f, g, type] of [
        [55, 0.6, "sine"],
        [110.4, 0.35, "sine"],
        [165, 0.25, "triangle"],
      ] as const) {
        const o = osc(ctx, type, f);
        const og = gainNode(ctx, humLp, g);
        o.connect(og);
        o.start(start);
        rig.sources.push(o);
        rig.detunables.push(o.detune);
        rig.nodes.push(og);
      }
      rig.nodes.push(humLp, hum);
    }
  }

  return rig;
}
