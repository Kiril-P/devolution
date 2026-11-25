import { describe, expect, it } from "vitest";
import { impulseResponse, karplusStrong, makeLoopable, rainNoise, vinylCrackle } from "./buffers";
import { mulberry32 } from "./theory";

const rms = (d: Float32Array, from: number, to: number) => {
  let s = 0;
  for (let i = from; i < to; i++) s += d[i] * d[i];
  return Math.sqrt(s / (to - from));
};
const peak = (d: Float32Array) => d.reduce((m, x) => Math.max(m, Math.abs(x)), 0);

describe("karplusStrong", () => {
  it("renders a decaying, normalised, finite string", () => {
    const sr = 48000;
    const { data, rate } = karplusStrong(sr, 220, 1.5, mulberry32(5));
    expect(data.length).toBe(sr * 1.5);
    expect(data.every(Number.isFinite)).toBe(true);
    expect(peak(data)).toBeCloseTo(0.8, 5);
    expect(rms(data, data.length * 0.8, data.length)).toBeLessThan(
      rms(data, 0, data.length * 0.1) * 0.5,
    );
    // Tuning correction stays within a few percent.
    expect(rate).toBeGreaterThan(0.97);
    expect(rate).toBeLessThan(1.03);
  });
});

describe("loops and beds", () => {
  it("crossfades the end into the start", () => {
    const src = new Float32Array(1000).map((_, i) => i / 1000);
    const out = makeLoopable(src, 100);
    expect(out.length).toBe(900);
    // The loop seam: the end (src[899]) continues into the start (close to src[900]).
    expect(Math.abs(out[0] - src[900])).toBeLessThan(0.01);
  });

  it("stays within headroom", () => {
    const rng = mulberry32(2);
    for (const d of [
      vinylCrackle(8000, 2, rng),
      rainNoise(8000, 2, rng),
      rainNoise(8000, 2, rng, true),
    ]) {
      expect(d.every(Number.isFinite)).toBe(true);
      expect(peak(d)).toBeLessThanOrEqual(0.9 + 1e-6);
    }
  });

  it("builds a stereo impulse response that decays", () => {
    const [l, r] = impulseResponse(8000, 2, mulberry32(9));
    expect(l.length).toBe(16000);
    expect(r.length).toBe(16000);
    expect(l).not.toEqual(r);
    expect(rms(l, 12000, 16000)).toBeLessThan(rms(l, 0, 4000) * 0.1);
  });
});
