// Pure, generative composition for the five stage loops. A Composer produces one bar of note
// events at a time from a seeded RNG; the player (player.ts) turns events into sound.
//
// Variety comes from several independent layers that never line up on a short cycle:
// - chords follow a Markov chain (never the same chord twice in a row), returning home to the
//   tonic at most phrase starts;
// - every 8-bar phrase picks an energy level (sparse / medium / full) and a new pattern;
// - melodies are random walks over the scale that snap to chord tones on strong beats and
//   sometimes reuse the previous bar's rhythm (so they sound like phrases, not noise);
// - drum hits, ghost notes and fills are probabilistic.

import {
  between,
  chordPitchClasses,
  clamp,
  degreeSemitone,
  degreeToMidi,
  mulberry32,
  nextDegree,
  pick,
  voiceChord,
  weightedIndex,
} from "./theory";
import type { Mode, Rng, Voicing } from "./theory";

export const STEPS_PER_BAR = 16;

export type VoiceName =
  | "keys"
  | "pad"
  | "pluck"
  | "marimba"
  | "bell"
  | "glass"
  | "chip"
  | "bass"
  | "sub"
  | "kick"
  | "snare"
  | "brush"
  | "rim"
  | "clap"
  | "hat"
  | "ohat"
  | "shaker"
  | "pump"
  | "tink"
  | "espresso";

/** Voices that make up "the beat". They drop out while payroll has bounced. */
export const BEAT_VOICES: ReadonlySet<VoiceName> = new Set<VoiceName>([
  "kick",
  "snare",
  "brush",
  "rim",
  "clap",
  "hat",
  "ohat",
  "shaker",
  "pump",
]);

export interface NoteEvent {
  /** 0..15 within the bar. */
  step: number;
  voice: VoiceName;
  /** MIDI note; 0 for unpitched voices. */
  midi: number;
  /** 0..1 */
  vel: number;
  /** Length in steps. */
  dur: number;
  /** Extra delay in seconds (strums, laid-back hits). */
  nudge?: number;
}

export type Energy = 0 | 1 | 2;

export interface BarPlan {
  index: number;
  degree: number;
  chord: number[];
  bass: number;
  energy: Energy;
  events: NoteEvent[];
}

export interface PartMemory {
  melodyDeg: number;
  rhythm: number[] | null;
  pattern: number;
  arpDir: number;
  arpPos: number;
  nextEspresso: number;
}

export interface BarCtx {
  spec: StageSpec;
  index: number;
  barInPhrase: number;
  energy: Energy;
  degree: number;
  /** Voiced chord, ascending MIDI notes. */
  chord: number[];
  /** Chord root in the bass register. */
  bass: number;
  chordChanged: boolean;
  /** Pitch classes of the chord, including its root. */
  chordPcs: ReadonlySet<number>;
  mem: PartMemory;
}

export type Part = (c: BarCtx, rng: Rng) => NoteEvent[];

export type StageId = 1 | 2 | 3 | 4 | 5;

export interface StageSpec {
  /** 1..5, or "boot" for the loading screen's theme (BOOT_THEME). */
  id: StageId | "boot";
  name: string;
  bpm: number;
  /** 0..0.5 of a step. */
  swing: number;
  rootMidi: number;
  mode: Mode;
  voicing: Voicing;
  /** Lowest note of chord voicings. */
  chordLow: number;
  /** Lowest note of the bass register. */
  bassLow: number;
  barsPerChord: number;
  phraseLen: number;
  energyWeights: readonly [number, number, number];
  /** Markov weights between scale degrees 0..6 (row = from, column = to). */
  transitions: readonly (readonly number[])[];
  parts: readonly Part[];
}

// ---------------------------------------------------------------------------------------------
// Building blocks

const mod = (n: number, m: number): number => ((n % m) + m) % m;

function ev(
  step: number,
  voice: VoiceName,
  midi: number,
  vel: number,
  dur: number,
  nudge = 0,
): NoteEvent {
  return nudge > 0 ? { step, voice, midi, vel, dur, nudge } : { step, voice, midi, vel, dur };
}

/** All chord notes at once, rolled upward by `spread` seconds per note. */
function strum(
  rng: Rng,
  notes: readonly number[],
  step: number,
  voice: VoiceName,
  vel: number,
  dur: number,
  spread: number,
  lay = 0,
): NoteEvent[] {
  return notes.map((m, i) =>
    ev(step, voice, m, vel * between(rng, 0.85, 1.05), dur, lay + i * spread),
  );
}

function makeRhythm(rng: Rng, density: number): number[] {
  const steps: number[] = [];
  let last = -2;
  for (let s = 0; s < STEPS_PER_BAR; s++) {
    if (s - last < 2) continue;
    const weight = s % 4 === 0 ? 1.3 : s % 2 === 0 ? 0.9 : 0.45;
    if (rng() < density * weight) {
      steps.push(s);
      last = s;
    }
  }
  if (steps.length === 0) steps.push(pick(rng, [0, 4, 8, 10]));
  return steps.slice(0, 6);
}

const WALK = [-2, -1, -1, 0, 1, 1, 2, 3, -3];

interface MelodyOpts {
  voice: VoiceName;
  /** Scale-degree range (degree 0 = key root). */
  lo: number;
  hi: number;
  density: number;
  vel: number;
  dur: number;
  /** Scale degrees (0..6) to step around. */
  avoid?: readonly number[];
}

function isChordTone(c: BarCtx, deg: number): boolean {
  return c.chordPcs.has(mod(c.spec.rootMidi + degreeSemitone(c.spec.mode, deg), 12));
}

function melody(c: BarCtx, rng: Rng, o: MelodyOpts): NoteEvent[] {
  const m = c.mem;
  const rhythm = m.rhythm && rng() < 0.5 ? m.rhythm : makeRhythm(rng, o.density);
  m.rhythm = rhythm;
  return rhythm.map((step) => {
    let deg = clamp(m.melodyDeg + pick(rng, WALK), o.lo, o.hi);
    if (step % 4 === 0) {
      for (const d of [0, 1, -1, 2, -2]) {
        const cand = deg + d;
        if (cand >= o.lo && cand <= o.hi && isChordTone(c, cand)) {
          deg = cand;
          break;
        }
      }
    }
    if (o.avoid?.includes(mod(deg, 7))) deg += deg < o.hi ? 1 : -1;
    m.melodyDeg = deg;
    const midi = degreeToMidi(c.spec.rootMidi, c.spec.mode, deg);
    return ev(step, o.voice, midi, o.vel * between(rng, 0.75, 1.05), o.dur);
  });
}

interface DrumOpts {
  snare: VoiceName;
  hat: VoiceName;
  /** Lowest energy at which hats play. */
  hatEnergy: Energy;
}

/** Dusty, swung boom-bap with probabilistic kicks, ghost notes and phrase-end fills. */
function lofiDrums(o: DrumOpts): Part {
  return (c, rng) => {
    if (c.energy === 0) return rng() < 0.5 ? [ev(0, "kick", 0, 0.5, 1)] : [];
    const out: NoteEvent[] = [ev(0, "kick", 0, 0.9, 1)];
    const fill = c.barInPhrase === c.spec.phraseLen - 1;
    if (rng() < 0.65) out.push(ev(10, "kick", 0, 0.7, 1));
    else if (rng() < 0.5) out.push(ev(11, "kick", 0, 0.6, 1));
    if (rng() < 0.25) out.push(ev(7, "kick", 0, 0.45, 1));
    out.push(ev(4, o.snare, 0, 0.75, 1), ev(12, o.snare, 0, 0.8, 1));
    if (rng() < 0.2) out.push(ev(15, o.snare, 0, 0.22, 1));
    if (fill) out.push(ev(14, o.snare, 0, 0.4, 1), ev(15, o.snare, 0, 0.5, 1));
    if (c.energy >= o.hatEnergy) {
      for (let s = 0; s < STEPS_PER_BAR; s += 2) {
        if (c.energy === 1 && s % 4 !== 0 && rng() < 0.5) continue;
        if (rng() < 0.08) continue;
        out.push(ev(s, o.hat, 0, (s % 4 === 0 ? 0.55 : 0.4) + rng() * 0.15, 1));
      }
      if (c.energy === 2) {
        for (let s = 1; s < STEPS_PER_BAR; s += 2) {
          if (rng() < 0.15) out.push(ev(s, o.hat, 0, 0.2, 1));
        }
      }
    }
    return out;
  };
}

// ---------------------------------------------------------------------------------------------
// 1. The Basement: dusty Rhodes chords, round bass, swung brushed drums (beds: crackle, rain)

const basementKeys: Part = (c, rng) => {
  const vel = c.energy === 0 ? 0.45 : 0.6;
  const out = strum(
    rng,
    c.chord,
    0,
    "keys",
    vel,
    rng() < 0.3 ? 10 : 15,
    0.018,
    between(rng, 0, 0.03),
  );
  if (c.energy > 0 && rng() < 0.35) {
    out.push(...strum(rng, c.chord.slice(1), pick(rng, [6, 10, 11]), "keys", 0.42, 5, 0.012));
  }
  return out;
};

const basementBass: Part = (c, rng) => {
  if (c.energy === 0 && rng() < 0.5) return [];
  const out = [ev(0, "bass", c.bass, 0.8, 7)];
  if (rng() < 0.55)
    out.push(ev(pick(rng, [8, 10]), "bass", rng() < 0.6 ? c.bass : c.bass + 7, 0.6, 4));
  if (rng() < 0.25) out.push(ev(14, "bass", c.bass + pick(rng, [-2, 2, 3]), 0.45, 2));
  return out;
};

const basementMelody: Part = (c, rng) =>
  c.energy === 2 && c.barInPhrase >= 2 && rng() < 0.7
    ? melody(c, rng, { voice: "keys", lo: 11, hi: 18, density: 0.22, vel: 0.36, dur: 3 })
    : [];

// ---------------------------------------------------------------------------------------------
// 2. The Garage: fingerpicked, slightly detuned plucked strings (bed: rain on a tin roof)

/** [step, note]: note -1 = bass root, -2 = bass fifth, 0.. = chord note (ascending). */
const PICK_PATTERNS: readonly (readonly [number, number][])[] = [
  [
    [0, -1],
    [2, 1],
    [4, 2],
    [6, 3],
    [8, -1],
    [10, 2],
    [12, 1],
    [14, 3],
  ],
  [
    [0, -1],
    [3, 1],
    [6, 2],
    [8, 3],
    [10, 2],
    [12, 1],
    [14, 0],
  ],
  [
    [0, -1],
    [4, 2],
    [7, 3],
    [10, 1],
    [12, -2],
  ],
  [
    [0, -1],
    [2, 0],
    [3, 1],
    [6, 2],
    [8, -1],
    [11, 3],
    [13, 2],
  ],
];

const garagePluck: Part = (c, rng) => {
  if (c.energy === 0) {
    const out = strum(rng, [c.bass + 12, ...c.chord], 0, "pluck", 0.45, 14, 0.035);
    if (rng() < 0.5) out.push(ev(8, "pluck", c.chord[c.chord.length - 1], 0.3, 8));
    return out;
  }
  const out: NoteEvent[] = [];
  for (const [step, idx] of PICK_PATTERNS[c.mem.pattern % PICK_PATTERNS.length]) {
    if (step !== 0 && rng() < 0.1) continue;
    const midi =
      idx === -1
        ? c.bass + 12
        : idx === -2
          ? c.bass + 19
          : c.chord[Math.min(idx, c.chord.length - 1)];
    out.push(ev(step, "pluck", midi, step === 0 ? 0.7 : 0.5 + rng() * 0.15, 8));
  }
  if (c.energy === 2 && c.barInPhrase % 2 === 1 && rng() < 0.5) {
    out.push(...melody(c, rng, { voice: "pluck", lo: 9, hi: 16, density: 0.2, vel: 0.45, dur: 6 }));
  }
  return out;
};

const garageBass: Part = (c, rng) => {
  if (c.energy === 0) return [];
  const out = [ev(0, "bass", c.bass, 0.6, 10)];
  if (rng() < 0.4) out.push(ev(8, "bass", c.bass, 0.45, 6));
  return out;
};

/** Raindrops on corrugated metal: a few random, unquantised tinks per bar. */
const garageTinks: Part = (c, rng) => {
  const out: NoteEvent[] = [];
  const n = Math.floor(rng() * 4);
  for (let i = 0; i < n; i++) {
    const nudge = rng() * 0.12;
    out.push(
      ev(
        Math.floor(rng() * STEPS_PER_BAR),
        "tink",
        86 + Math.floor(rng() * 16),
        0.2 + rng() * 0.3,
        1,
        nudge,
      ),
    );
  }
  return c.energy === 2 ? out.slice(0, 2) : out;
};

// ---------------------------------------------------------------------------------------------
// 3. Coworking Space: soft deep-house pad, offbeat bass, four-on-the-floor (espresso machine)

const coworkPad: Part = (c, rng) =>
  c.chordChanged
    ? strum(rng, c.chord, 0, "pad", 0.7, c.spec.barsPerChord * STEPS_PER_BAR - 1, 0.04)
    : [];

const coworkStabs: Part = (c, rng) => {
  if (c.energy < 2 || rng() > 0.45) return [];
  const upper = c.chord.slice(1).map((n) => n + 12);
  return pick(rng, [[6], [14], [6, 14], [3, 11]]).flatMap((s) =>
    strum(rng, upper, s, "keys", 0.3, 2, 0.006),
  );
};

const coworkBass: Part = (c, rng) => {
  if (c.energy === 0) return c.chordChanged ? [ev(0, "bass", c.bass, 0.5, 30)] : [];
  const out: NoteEvent[] = [];
  for (const s of [2, 6, 10, 14]) {
    if (rng() < 0.1) continue;
    out.push(ev(s, "bass", s === 10 && rng() < 0.3 ? c.bass + 12 : c.bass, 0.65, 2));
  }
  return out;
};

const houseDrums: Part = (c, rng) => {
  if (c.energy === 0) return [];
  const out: NoteEvent[] = [];
  const kick = c.energy === 1 ? 0.65 : 0.8;
  for (const s of [0, 4, 8, 12]) out.push(ev(s, "kick", 0, kick, 1), ev(s, "pump", 0, 1, 4));
  for (const s of [2, 6, 10, 14]) out.push(ev(s, "ohat", 0, 0.35 + rng() * 0.1, 1));
  if (c.energy === 2) {
    out.push(ev(4, "clap", 0, 0.55, 1), ev(12, "clap", 0, 0.55, 1));
    for (let s = 0; s < STEPS_PER_BAR; s++) {
      if (rng() < 0.1) continue;
      out.push(ev(s, "shaker", 0, s % 2 ? 0.18 : 0.28, 1));
    }
    if (c.barInPhrase === c.spec.phraseLen - 1 && rng() < 0.6) out.push(ev(15, "clap", 0, 0.3, 1));
  }
  return out;
};

const coworkEspresso: Part = (c, rng) => {
  if (c.index < c.mem.nextEspresso) return [];
  c.mem.nextEspresso = c.index + 7 + Math.floor(rng() * 10);
  return [ev(pick(rng, [2, 6, 9]), "espresso", 0, between(rng, 0.6, 1), 24)];
};

// ---------------------------------------------------------------------------------------------
// 4. Tech Campus: glossy marimba ostinato, soft pad, polite percussion, a hollow room

const MARIMBA_MASKS: readonly (readonly number[])[] = [
  [1, 0, 1, 0, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 0],
  [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0],
  [1, 0, 1, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 0, 0],
  [1, 0, 0, 0, 1, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 1],
];

/** Walks a note pool: 0 up, 1 down, 2 pendulum, 3 random. Mutates mem.arpPos. */
function arpNote(c: BarCtx, rng: Rng, pool: readonly number[]): number {
  const m = c.mem;
  const n = pool.length;
  let pos: number;
  switch (m.arpDir % 4) {
    case 0:
      pos = m.arpPos % n;
      break;
    case 1:
      pos = n - 1 - (m.arpPos % n);
      break;
    case 2: {
      const cycle = Math.max(1, 2 * n - 2);
      const k = m.arpPos % cycle;
      pos = k < n ? k : cycle - k;
      break;
    }
    default:
      pos = Math.floor(rng() * n);
  }
  m.arpPos++;
  return pool[pos];
}

const campusMarimba: Part = (c, rng) => {
  const mask = MARIMBA_MASKS[c.mem.pattern % MARIMBA_MASKS.length];
  const pool = [...c.chord, c.chord[0] + 12, c.chord[1] + 12];
  const out: NoteEvent[] = [];
  for (let s = 0; s < STEPS_PER_BAR; s++) {
    if (!mask[s]) continue;
    if (c.energy === 0 && s % 4 !== 0) continue;
    let midi = arpNote(c, rng, pool);
    if (rng() < 0.08) midi += pick(rng, [-2, 2]); // a passing tone now and then
    out.push(ev(s, "marimba", midi, s % 4 === 0 ? 0.7 : 0.5 + rng() * 0.1, 2));
  }
  out.push(ev(0, "marimba", c.bass + 12, 0.6, 4));
  if (c.energy > 0) out.push(ev(rng() < 0.6 ? 10 : 8, "marimba", c.bass + 12, 0.45, 4));
  return out;
};

const campusPad: Part = (c, rng) => {
  const out = c.chordChanged ? strum(rng, c.chord, 0, "pad", 0.35, 31, 0.03) : [];
  if (c.energy > 0) out.push(ev(0, "bass", c.bass, 0.5, 12));
  return out;
};

const campusBell: Part = (c, rng) =>
  c.energy === 2 && c.barInPhrase % 2 === 1
    ? melody(c, rng, { voice: "bell", lo: 14, hi: 21, density: 0.15, vel: 0.3, dur: 4, avoid: [3] })
    : [];

const CAMPUS_RIMS: readonly (readonly number[])[] = [
  [3, 10],
  [6, 14],
  [3, 7, 11],
];

const campusPerc: Part = (c, rng) => {
  if (c.energy === 0) return rng() < 0.5 ? [ev(8, "shaker", 0, 0.2, 1)] : [];
  const out: NoteEvent[] = [ev(0, "kick", 0, 0.55, 1), ev(8, "kick", 0, 0.5, 1)];
  if (rng() < 0.4) out.push(ev(6, "kick", 0, 0.35, 1));
  for (let s = 0; s < STEPS_PER_BAR; s++) {
    if (rng() < 0.12) continue;
    out.push(ev(s, "shaker", 0, s % 4 === 0 ? 0.25 : 0.15, 1));
  }
  for (const s of CAMPUS_RIMS[c.mem.pattern % CAMPUS_RIMS.length])
    out.push(ev(s, "rim", 0, 0.3, 1));
  if (c.energy === 2) out.push(ev(4, "clap", 0, 0.4, 1), ev(12, "clap", 0, 0.4, 1));
  return out;
};

// ---------------------------------------------------------------------------------------------
// 5. Orbital HQ: wide ambient pad, slow echoing arpeggio, a sub, distant twinkles (bed: hum)

const orbitalPad: Part = (c, rng) =>
  c.chordChanged
    ? strum(rng, c.chord, 0, "pad", 0.6, c.spec.barsPerChord * STEPS_PER_BAR + 4, 0.08)
    : [];

const orbitalSub: Part = (c) =>
  c.chordChanged && c.energy > 0
    ? [ev(0, "sub", c.bass, 0.6, c.spec.barsPerChord * STEPS_PER_BAR - 2)]
    : [];

const orbitalArp: Part = (c, rng) => {
  const pool = [...new Set([...c.chord, ...c.chord.map((n) => n + 12)])].sort((a, b) => a - b);
  const steps =
    c.energy === 0 ? [0, 4, 8, 12].filter(() => rng() < 0.6) : [0, 2, 4, 6, 8, 10, 12, 14];
  const out: NoteEvent[] = [];
  for (const s of steps) {
    if (c.energy === 1 && s % 4 !== 0 && rng() < 0.3) continue;
    const midi = arpNote(c, rng, pool);
    const vel = (s % 8 === 0 ? 0.5 : 0.4) + rng() * 0.08;
    out.push(ev(s, "glass", midi, vel, 3));
    if (s + 3 < STEPS_PER_BAR) out.push(ev(s + 3, "glass", midi, vel * 0.35, 3));
    if (s + 6 < STEPS_PER_BAR) out.push(ev(s + 6, "glass", midi, vel * 0.15, 3));
  }
  return out;
};

const orbitalTwinkle: Part = (c, rng) => {
  if (rng() > 0.25) return [];
  const deg = 14 + Math.floor(rng() * 8);
  return [
    ev(
      Math.floor(rng() * STEPS_PER_BAR),
      "bell",
      degreeToMidi(c.spec.rootMidi, c.spec.mode, deg),
      0.2,
      8,
    ),
  ];
};

// ---------------------------------------------------------------------------------------------
// 0. Boot screen: the night shift before the first save loads. Slow lo-fi chiptune: a dark,
//    slowly breathing pad, a soft square-wave arpeggio, a held bass and a sleepy brushed beat
//    (beds: rain, a little crackle).

const bootPad: Part = (c, rng) =>
  c.chordChanged
    ? strum(rng, c.chord, 0, "pad", 0.5, c.spec.barsPerChord * STEPS_PER_BAR - 1, 0.06)
    : [];

/** A gentle chip arpeggio an octave above the pad: quarters when sparse, else eighths. */
const bootArp: Part = (c, rng) => {
  const pool = [...c.chord.map((n) => n + 12), c.chord[0] + 24];
  const steps = c.energy === 0 ? [0, 4, 8, 12] : [0, 2, 4, 6, 8, 10, 12, 14];
  const out: NoteEvent[] = [];
  for (const s of steps) {
    if (s !== 0 && rng() < (c.energy === 2 ? 0.08 : 0.2)) continue;
    const vel = (s % 8 === 0 ? 0.55 : 0.42) + rng() * 0.08;
    out.push(ev(s, "chip", arpNote(c, rng, pool), vel, 2));
  }
  return out;
};

const bootBass: Part = (c, rng) => {
  if (c.chordChanged) return [ev(0, "bass", c.bass, 0.5, 14)];
  return c.energy > 0 && rng() < 0.5 ? [ev(8, "bass", c.bass, 0.38, 6)] : [];
};

/** The loading screen's theme: on D like the Basement, but darker (aeolian, not dorian). */
export const BOOT_THEME: StageSpec = {
  id: "boot",
  name: "Night shift (boot screen)",
  bpm: 66,
  swing: 0.12,
  rootMidi: 50, // D aeolian
  mode: "aeolian",
  voicing: "seventh",
  chordLow: 55,
  bassLow: 38,
  barsPerChord: 2,
  phraseLen: 8,
  energyWeights: [0.35, 0.45, 0.2],
  // i, III, iv, v, VI and VII; never the diminished ii.
  transitions: [
    [0, 0, 1, 3, 1, 4, 2],
    [2, 0, 0, 1, 1, 1, 0],
    [2, 0, 0, 2, 0, 2, 1],
    [3, 0, 1, 0, 2, 2, 1],
    [3, 0, 0, 2, 0, 2, 0],
    [2, 0, 1, 2, 1, 0, 3],
    [4, 0, 2, 1, 1, 2, 0],
  ],
  parts: [bootPad, bootArp, bootBass, lofiDrums({ snare: "brush", hat: "hat", hatEnergy: 2 })],
};

// ---------------------------------------------------------------------------------------------
// Stage table

export const STAGES: Record<StageId, StageSpec> = {
  1: {
    id: 1,
    name: "The Basement",
    bpm: 72,
    swing: 0.18,
    rootMidi: 50, // D dorian
    mode: "dorian",
    voicing: "rootless",
    chordLow: 55,
    bassLow: 36,
    barsPerChord: 1,
    phraseLen: 8,
    energyWeights: [0.2, 0.35, 0.45],
    transitions: [
      [0, 2, 3, 4, 2, 0, 3],
      [3, 0, 2, 2, 2, 0, 1],
      [2, 1, 0, 3, 1, 0, 2],
      [4, 1, 2, 0, 2, 0, 2],
      [3, 1, 2, 2, 0, 0, 2],
      [2, 0, 0, 1, 1, 0, 1],
      [3, 1, 2, 2, 1, 0, 0],
    ],
    parts: [
      basementKeys,
      basementBass,
      basementMelody,
      lofiDrums({ snare: "brush", hat: "hat", hatEnergy: 1 }),
    ],
  },
  2: {
    id: 2,
    name: "The Garage",
    bpm: 80,
    swing: 0.08,
    rootMidi: 45, // A aeolian
    mode: "aeolian",
    voicing: "seventh",
    chordLow: 52,
    bassLow: 33,
    barsPerChord: 1,
    phraseLen: 8,
    energyWeights: [0.25, 0.35, 0.4],
    transitions: [
      [0, 0, 3, 3, 2, 4, 3],
      [1, 0, 0, 0, 1, 0, 0],
      [2, 0, 0, 2, 1, 3, 3],
      [3, 0, 2, 0, 2, 2, 2],
      [3, 0, 1, 2, 0, 3, 1],
      [2, 0, 3, 2, 1, 0, 4],
      [4, 0, 3, 1, 1, 2, 0],
    ],
    parts: [
      garagePluck,
      garageBass,
      garageTinks,
      lofiDrums({ snare: "snare", hat: "hat", hatEnergy: 2 }),
    ],
  },
  3: {
    id: 3,
    name: "Coworking Space",
    bpm: 104,
    swing: 0,
    rootMidi: 41, // F dorian
    mode: "dorian",
    voicing: "rootless",
    chordLow: 53,
    bassLow: 36,
    barsPerChord: 2,
    phraseLen: 8,
    energyWeights: [0.15, 0.35, 0.5],
    transitions: [
      [0, 1, 2, 3, 2, 0, 4],
      [2, 0, 1, 1, 2, 0, 1],
      [2, 1, 0, 3, 1, 0, 2],
      [4, 1, 1, 0, 1, 0, 2],
      [3, 0, 2, 2, 0, 0, 1],
      [1, 0, 0, 1, 0, 0, 1],
      [4, 1, 2, 3, 1, 0, 0],
    ],
    parts: [coworkPad, coworkStabs, coworkBass, houseDrums, coworkEspresso],
  },
  4: {
    id: 4,
    name: "Tech Campus",
    bpm: 96,
    swing: 0,
    rootMidi: 53, // F ionian
    mode: "ionian",
    voicing: "seventh",
    chordLow: 60,
    bassLow: 36,
    barsPerChord: 2,
    phraseLen: 8,
    energyWeights: [0.2, 0.35, 0.45],
    transitions: [
      [0, 1, 1, 4, 3, 3, 0],
      [1, 0, 0, 1, 4, 0, 0],
      [1, 0, 0, 2, 0, 3, 0],
      [4, 2, 1, 0, 4, 2, 0],
      [3, 1, 1, 2, 0, 4, 0],
      [1, 2, 1, 4, 3, 0, 0],
      [1, 0, 0, 0, 0, 0, 0],
    ],
    parts: [campusMarimba, campusPad, campusBell, campusPerc],
  },
  5: {
    id: 5,
    name: "Orbital HQ",
    bpm: 64,
    swing: 0,
    rootMidi: 52, // E lydian
    mode: "lydian",
    voicing: "ninth",
    chordLow: 52,
    bassLow: 40,
    barsPerChord: 2,
    phraseLen: 8,
    energyWeights: [0.3, 0.4, 0.3],
    transitions: [
      [0, 4, 2, 0, 2, 3, 1],
      [4, 0, 1, 0, 1, 2, 0],
      [2, 1, 0, 0, 1, 3, 0],
      [1, 0, 0, 0, 0, 0, 0],
      [3, 2, 1, 0, 0, 2, 0],
      [3, 2, 1, 0, 2, 0, 0],
      [2, 0, 0, 0, 1, 1, 0],
    ],
    parts: [orbitalPad, orbitalSub, orbitalArp, orbitalTwinkle],
  },
};

export function isStageId(n: number): n is StageId {
  return n === 1 || n === 2 || n === 3 || n === 4 || n === 5;
}

// ---------------------------------------------------------------------------------------------
// Composer

export class Composer {
  readonly spec: StageSpec;
  private readonly rng: Rng;
  private index = 0;
  private degree = 0;
  private voicing: number[] | null = null;
  private energy: Energy = 1;
  private readonly mem: PartMemory;

  constructor(spec: StageSpec, seed: number) {
    this.spec = spec;
    this.rng = mulberry32(seed);
    this.mem = {
      melodyDeg: 12,
      rhythm: null,
      pattern: 0,
      arpDir: 0,
      arpPos: 0,
      nextEspresso: 3 + Math.floor(this.rng() * 4),
    };
  }

  private pickEnergy(): Energy {
    const w = [...this.spec.energyWeights];
    if (this.energy === 0) w[0] = 0; // never two sparse phrases in a row
    return weightedIndex(this.rng, w) as Energy;
  }

  next(): BarPlan {
    const s = this.spec;
    const rng = this.rng;
    const index = this.index++;
    const barInPhrase = index % s.phraseLen;

    if (barInPhrase === 0) {
      if (index > 0) this.energy = this.pickEnergy();
      this.mem.pattern = Math.floor(rng() * 8);
      this.mem.arpDir = Math.floor(rng() * 4);
      this.mem.rhythm = null;
    }

    const chordChanged = index % s.barsPerChord === 0;
    if (chordChanged && index > 0) {
      this.degree =
        barInPhrase === 0 && this.degree !== 0 && rng() < 0.6
          ? 0
          : nextDegree(rng, s.transitions, this.degree);
    }
    const pcs = chordPitchClasses(s.rootMidi, s.mode, this.degree, s.voicing);
    if (chordChanged || !this.voicing) this.voicing = voiceChord(pcs, this.voicing, s.chordLow);
    const rootPc = mod(s.rootMidi + degreeSemitone(s.mode, this.degree), 12);
    const bass = s.bassLow + mod(rootPc - s.bassLow, 12);

    const ctx: BarCtx = {
      spec: s,
      index,
      barInPhrase,
      energy: this.energy,
      degree: this.degree,
      chord: this.voicing,
      bass,
      chordChanged,
      chordPcs: new Set([...pcs, rootPc]),
      mem: this.mem,
    };

    const events: NoteEvent[] = [];
    for (const part of s.parts) {
      for (const e of part(ctx, rng)) {
        if (e.step < 0 || e.step >= STEPS_PER_BAR || !(e.vel > 0)) continue;
        events.push({ ...e, vel: Math.min(1, e.vel) });
      }
    }
    events.sort((a, b) => a.step - b.step);
    return { index, degree: this.degree, chord: this.voicing, bass, energy: this.energy, events };
  }
}
