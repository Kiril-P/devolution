import { describe, expect, it } from "vitest";
import { BEAT_VOICES, BOOT_THEME, Composer, STAGES, STEPS_PER_BAR } from "./stages";
import type { BarPlan, StageId, StageSpec } from "./stages";
import { stepDuration } from "./timing";

const ids: StageId[] = [1, 2, 3, 4, 5];

function bars(id: StageId | StageSpec, n: number, seed = 1234): BarPlan[] {
  const c = new Composer(typeof id === "object" ? id : STAGES[id], seed);
  return Array.from({ length: n }, () => c.next());
}

const signature = (b: BarPlan) =>
  `${b.degree}|` + b.events.map((e) => `${e.step}${e.voice}${e.midi}`).join(",");

// Every stage loop, and the boot screen's theme, follow the same rules.
const specs = [...ids.map((id) => STAGES[id]), BOOT_THEME].map((s) => [s.name, s] as const);

describe.each(specs)("%s composer", (_name, spec) => {
  const barSeconds = stepDuration(spec.bpm) * STEPS_PER_BAR;
  const barsPerMinute = Math.ceil(60 / barSeconds);
  const plan = bars(spec, 128);

  it("is deterministic for a seed and varies across seeds", () => {
    expect(bars(spec, 16).map(signature)).toEqual(bars(spec, 16).map(signature));
    expect(bars(spec, 16, 99).map(signature)).not.toEqual(bars(spec, 16).map(signature));
  });

  it("emits well-formed events", () => {
    for (const b of plan) {
      for (const e of b.events) {
        expect(e.step).toBeGreaterThanOrEqual(0);
        expect(e.step).toBeLessThan(STEPS_PER_BAR);
        expect(e.vel).toBeGreaterThan(0);
        expect(e.vel).toBeLessThanOrEqual(1);
        expect(e.dur).toBeGreaterThan(0);
        expect(Number.isFinite(e.midi)).toBe(true);
      }
      expect(b.chord.every((n) => n >= spec.chordLow && n < spec.chordLow + 36)).toBe(true);
    }
  });

  it("changes chords only on chord boundaries, never to the same chord", () => {
    for (let i = 1; i < plan.length; i++) {
      if (i % spec.barsPerChord === 0) expect(plan[i].degree).not.toBe(plan[i - 1].degree);
      else expect(plan[i].degree).toBe(plan[i - 1].degree);
    }
  });

  it("does not loop obviously within a minute", () => {
    const minute = plan.slice(0, barsPerMinute);
    // Most bars are unique...
    expect(new Set(minute.map(signature)).size).toBeGreaterThan(minute.length * 0.7);
    // ...and the chord sequence is not a short repeating cycle.
    const chords = plan.filter((_, i) => i % spec.barsPerChord === 0).map((b) => b.degree);
    const window = chords.slice(0, Math.max(8, Math.ceil(barsPerMinute / spec.barsPerChord)));
    for (let period = 1; period <= 4; period++) {
      const periodic = window.every((d, i) => i < period || d === window[i - period]);
      expect(periodic).toBe(false);
    }
  });

  it("varies its energy between phrases", () => {
    expect(new Set(plan.map((b) => b.energy)).size).toBeGreaterThan(1);
  });
});

describe("stage character", () => {
  it("keeps Orbital HQ beatless", () => {
    for (const b of bars(5, 64)) expect(b.events.some((e) => BEAT_VOICES.has(e.voice))).toBe(false);
  });

  it("gives every other stage a beat", () => {
    for (const id of [1, 2, 3, 4] as const) {
      expect(bars(id, 32).some((b) => b.events.some((e) => BEAT_VOICES.has(e.voice)))).toBe(true);
    }
  });

  it("brews espresso now and then in the coworking space", () => {
    const n = bars(3, 64).filter((b) => b.events.some((e) => e.voice === "espresso")).length;
    expect(n).toBeGreaterThanOrEqual(3);
    expect(n).toBeLessThanOrEqual(12);
  });
});

describe("boot screen theme", () => {
  const plan = bars(BOOT_THEME, 64);

  it("is slow and dark", () => {
    expect(BOOT_THEME.bpm).toBeLessThanOrEqual(72);
    expect(BOOT_THEME.mode).toBe("aeolian");
  });

  it("holds a pad on every chord and arpeggiates on the chip in every bar", () => {
    for (const b of plan) {
      if (b.index % BOOT_THEME.barsPerChord === 0)
        expect(b.events.some((e) => e.voice === "pad")).toBe(true);
      const arp = b.events.filter((e) => e.voice === "chip");
      expect(arp.length).toBeGreaterThanOrEqual(1);
      // Above the pad, and only on notes of the chord playing.
      for (const e of arp) expect(b.chord.map((n) => n % 12)).toContain(e.midi % 12);
      expect(Math.min(...arp.map((e) => e.midi))).toBeGreaterThan(Math.min(...b.chord));
    }
  });

  it("stays calm: a soft beat, never busier than eighth notes on the chip", () => {
    for (const b of plan) {
      const chipSteps = b.events.filter((e) => e.voice === "chip").map((e) => e.step);
      expect(chipSteps.every((s) => s % 2 === 0)).toBe(true);
      for (const e of b.events)
        if (BEAT_VOICES.has(e.voice)) expect(e.vel).toBeLessThanOrEqual(0.9);
    }
  });
});
