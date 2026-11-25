import { describe, expect, it } from "vitest";
import {
  chordPitchClasses,
  degreeSemitone,
  mulberry32,
  nextDegree,
  pentatonic,
  sfxKeyRoot,
  voiceChord,
  weightedIndex,
} from "./theory";

describe("mulberry32", () => {
  it("is deterministic and stays in [0, 1)", () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    for (let i = 0; i < 1000; i++) {
      const x = a();
      expect(x).toBe(b());
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });
});

describe("weightedIndex", () => {
  it("never picks a zero weight", () => {
    const rng = mulberry32(1);
    for (let i = 0; i < 500; i++) expect(weightedIndex(rng, [0, 3, 0, 1])).not.toBe(0);
  });
});

describe("scales and chords", () => {
  it("wraps scale degrees across octaves", () => {
    expect(degreeSemitone("ionian", 0)).toBe(0);
    expect(degreeSemitone("ionian", 7)).toBe(12);
    expect(degreeSemitone("dorian", 2)).toBe(3);
    expect(degreeSemitone("aeolian", -1)).toBe(-2);
  });

  it("builds diatonic chords", () => {
    // D dorian, chord i, rootless (3-5-7-9): F A C E
    expect(chordPitchClasses(50, "dorian", 0, "rootless")).toEqual([5, 9, 0, 4]);
    // F ionian, chord IV, seventh: Bb D F A
    expect(chordPitchClasses(53, "ionian", 3, "seventh")).toEqual([10, 2, 5, 9]);
  });

  it("voices chords ascending, at or above the floor, with smooth motion", () => {
    const pcs1 = chordPitchClasses(50, "dorian", 0, "rootless");
    const pcs2 = chordPitchClasses(50, "dorian", 3, "rootless");
    const v1 = voiceChord(pcs1, null, 55);
    const v2 = voiceChord(pcs2, v1, 55);
    for (const v of [v1, v2]) {
      expect(v.every((n) => n >= 55)).toBe(true);
      expect([...v].sort((a, b) => a - b)).toEqual(v);
    }
    expect(new Set(v2.map((n) => n % 12))).toEqual(new Set(pcs2));
    const motion = v1.reduce((s, n, i) => s + Math.abs(n - v2[i]), 0);
    expect(motion).toBeLessThanOrEqual(8);
  });

  it("follows the Markov table and never repeats a chord", () => {
    const table = [
      [0, 1, 0],
      [1, 0, 1],
      [1, 0, 0],
    ];
    const rng = mulberry32(3);
    let d = 0;
    for (let i = 0; i < 200; i++) {
      const n = nextDegree(rng, table, d);
      expect(n).not.toBe(d);
      expect(table[d][n]).toBeGreaterThan(0);
      d = n;
    }
  });
});

describe("sfx key", () => {
  it("uses the major pentatonic that fits each stage", () => {
    expect(sfxKeyRoot(50, "dorian") % 12).toBe(0); // D dorian -> C
    expect(sfxKeyRoot(45, "aeolian") % 12).toBe(0); // A aeolian -> C
    expect(sfxKeyRoot(53, "ionian") % 12).toBe(5); // F
    expect(sfxKeyRoot(52, "lydian") % 12).toBe(4); // E
    const r = sfxKeyRoot(41, "dorian");
    expect(r).toBeGreaterThanOrEqual(72);
    expect(r).toBeLessThan(84);
  });

  it("walks the pentatonic across octaves", () => {
    expect([0, 1, 2, 3, 4, 5, -1].map((i) => pentatonic(60, i))).toEqual([
      60, 62, 64, 67, 69, 72, 57,
    ]);
  });
});
