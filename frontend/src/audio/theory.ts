// Pure music theory helpers: random numbers, scales, chords and voice leading.
// Nothing in this file touches Web Audio, so it is safe to unit test in Node.

export type Rng = () => number;

/** Small, fast seeded PRNG (mulberry32). Returns floats in [0, 1). */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pick<T>(rng: Rng, items: readonly T[]): T {
  return items[Math.min(items.length - 1, Math.floor(rng() * items.length))];
}

export function between(rng: Rng, lo: number, hi: number): number {
  return lo + (hi - lo) * rng();
}

/** Picks an index with probability proportional to its weight. */
export function weightedIndex(rng: Rng, weights: readonly number[]): number {
  let total = 0;
  for (const w of weights) total += Math.max(0, w);
  if (total <= 0) return Math.min(weights.length - 1, Math.floor(rng() * weights.length));
  let r = rng() * total;
  for (let i = 0; i < weights.length; i++) {
    r -= Math.max(0, weights[i]);
    if (r < 0) return i;
  }
  return weights.length - 1;
}

export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** MIDI note number to frequency in Hz (A4 = 69 = 440 Hz). */
export const mtof = (midi: number): number => 440 * Math.pow(2, (midi - 69) / 12);

/** Cents to a playback-rate ratio. */
export const centsToRatio = (cents: number): number => Math.pow(2, cents / 1200);

export type Mode = "ionian" | "dorian" | "aeolian" | "lydian" | "mixolydian";

export const MODES: Record<Mode, readonly number[]> = {
  ionian: [0, 2, 4, 5, 7, 9, 11],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  aeolian: [0, 2, 3, 5, 7, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
};

const mod = (n: number, m: number): number => ((n % m) + m) % m;

/** Semitones above the key root for scale degree `degree` (0-based, any integer, wraps octaves). */
export function degreeSemitone(mode: Mode, degree: number): number {
  const scale = MODES[mode];
  return scale[mod(degree, 7)] + 12 * Math.floor(degree / 7);
}

/** MIDI note for a scale degree relative to a key root. */
export function degreeToMidi(rootMidi: number, mode: Mode, degree: number): number {
  return rootMidi + degreeSemitone(mode, degree);
}

/**
 * Chord colours, as scale-degree stacks in thirds above the chord root.
 * "rootless" is the jazzy 3-5-7-9 voicing; the bass is expected to play the root.
 */
export type Voicing = "triad" | "seventh" | "ninth" | "rootless";

const STACKS: Record<Voicing, readonly number[]> = {
  triad: [0, 2, 4],
  seventh: [0, 2, 4, 6],
  ninth: [0, 2, 4, 6, 8],
  rootless: [2, 4, 6, 8],
};

/** Pitch classes (0-11) of the diatonic chord built on `degree`. */
export function chordPitchClasses(
  rootMidi: number,
  mode: Mode,
  degree: number,
  voicing: Voicing,
): number[] {
  return STACKS[voicing].map((k) => mod(rootMidi + degreeSemitone(mode, degree + k), 12));
}

/** Stacks pitch classes upward from the first note at or above `low`, starting with pcs[0]. */
function stackFrom(pcs: readonly number[], low: number): number[] {
  const notes: number[] = [];
  let n = low + mod(pcs[0] - low, 12);
  notes.push(n);
  for (let k = 1; k < pcs.length; k++) {
    n = n + 1 + mod(pcs[k] - (n + 1), 12);
    notes.push(n);
  }
  return notes;
}

function voicingCost(a: readonly number[], b: readonly number[]): number {
  if (a.length === b.length) {
    let cost = 0;
    for (let i = 0; i < a.length; i++) cost += Math.abs(a[i] - b[i]);
    return cost;
  }
  const mean = (xs: readonly number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
  return Math.abs(mean(a) - mean(b)) * Math.max(a.length, b.length);
}

/**
 * Voices a chord (pitch classes) at or above `low`, choosing the inversion that moves the
 * least from the previous voicing. Notes come back ascending.
 */
export function voiceChord(
  pcs: readonly number[],
  prev: readonly number[] | null,
  low: number,
): number[] {
  if (pcs.length === 0) return [];
  let best: number[] = stackFrom(pcs, low);
  if (!prev || prev.length === 0) return best;
  let bestCost = Infinity;
  for (let r = 0; r < pcs.length; r++) {
    const rotated = pcs.slice(r).concat(pcs.slice(0, r));
    const cand = stackFrom(rotated, low);
    // Keep the top of the voicing from wandering too high.
    const cost = voicingCost(cand, prev) + Math.max(0, cand[cand.length - 1] - (low + 19)) * 2;
    if (cost < bestCost) {
      bestCost = cost;
      best = cand;
    }
  }
  return best;
}

/** Next chord degree from a Markov table. Never repeats the current degree. */
export function nextDegree(
  rng: Rng,
  table: readonly (readonly number[])[],
  current: number,
): number {
  const row = table[mod(current, table.length)].map((w, i) => (i === current ? 0 : w));
  return weightedIndex(rng, row);
}

/**
 * Root (MIDI, in the octave starting at `base`) of the major pentatonic that sits inside the
 * stage's key, so sound effects always fit the music that is playing.
 */
export function sfxKeyRoot(rootMidi: number, mode: Mode, base = 72): number {
  const shift: Record<Mode, number> = {
    ionian: 0,
    lydian: 0,
    mixolydian: 0,
    dorian: -2,
    aeolian: 3,
  };
  return base + mod(rootMidi + shift[mode] - base, 12);
}

export const MAJOR_PENTATONIC: readonly number[] = [0, 2, 4, 7, 9];

/** n-th note (any integer) of the major pentatonic above `root`. */
export function pentatonic(root: number, index: number): number {
  return root + MAJOR_PENTATONIC[mod(index, 5)] + 12 * Math.floor(index / 5);
}
