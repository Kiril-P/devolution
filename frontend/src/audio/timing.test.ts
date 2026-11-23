import { describe, expect, it } from "vitest";
import { StepClock, equalPowerCurve, mergeDuck, stepDuration, swingOffset } from "./timing";

describe("step timing", () => {
  it("computes 16th-note durations", () => {
    expect(stepDuration(120)).toBeCloseTo(0.125);
    expect(stepDuration(60, 2)).toBeCloseTo(0.5);
  });

  it("swings only odd steps", () => {
    expect(swingOffset(0, 0.2, 0.25)).toBe(0);
    expect(swingOffset(1, 0.2, 0.25)).toBeCloseTo(0.05);
    expect(swingOffset(2, 0.2, 0.25)).toBe(0);
  });
});

describe("StepClock", () => {
  it("fires every step inside the lookahead window, once", () => {
    const clock = new StepClock(1, 0.1);
    const fired: [number, number][] = [];
    const cb = (s: number, t: number) => fired.push([s, t]);
    clock.advance(1, 1.25, cb);
    expect(fired.map(([s]) => s)).toEqual([0, 1, 2]);
    clock.advance(1.05, 1.3, cb); // overlapping window: nothing repeats
    expect(fired.map(([s]) => s)).toEqual([0, 1, 2]);
    clock.advance(1.1, 1.35, cb);
    expect(fired.map(([s]) => s)).toEqual([0, 1, 2, 3]);
    expect(fired[3][1]).toBeCloseTo(1.3);
  });

  it("does not drift over a long session", () => {
    const clock = new StepClock(0, 60 / 72 / 4);
    let last = 0;
    for (let now = 0; now < 3600; now += 0.025)
      clock.advance(now, now + 0.2, (_s, t) => (last = t));
    expect(last).toBeCloseTo((clock.step - 1) * (60 / 72 / 4), 9);
  });

  it("skips ahead instead of bursting late notes after a stall", () => {
    const clock = new StepClock(0, 0.1);
    clock.advance(0, 0.2, () => undefined);
    const fired: number[] = [];
    clock.advance(5, 5.2, (_s, t) => fired.push(t));
    expect(fired.length).toBeLessThanOrEqual(3);
    expect(Math.min(...fired)).toBeGreaterThanOrEqual(5 - 0.1);
  });
});

describe("mergeDuck", () => {
  it("keeps the deeper duck and the later release", () => {
    let s = mergeDuck({ depth: 0, until: 0 }, 10, 0.6, 2);
    expect(s).toEqual({ depth: 0.6, until: 12 });
    s = mergeDuck(s, 10.5, 0.1, 0.1);
    expect(s).toEqual({ depth: 0.6, until: 12 });
    s = mergeDuck(s, 20, 0.1, 0.1);
    expect(s.depth).toBe(0.1);
    expect(s.until).toBeCloseTo(20.1);
  });
});

describe("equalPowerCurve", () => {
  it("fades in and out with constant power", () => {
    const fin = equalPowerCurve(33, "in");
    const fout = equalPowerCurve(33, "out");
    expect(fin[0]).toBeCloseTo(0);
    expect(fin[32]).toBeCloseTo(1);
    expect(fout[0]).toBeCloseTo(1);
    expect(fout[32]).toBeCloseTo(0);
    for (let i = 0; i < 33; i++) expect(fin[i] ** 2 + fout[i] ** 2).toBeCloseTo(1, 5);
  });
});
