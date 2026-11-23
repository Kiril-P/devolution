// Pure sample generators for noise beds, the reverb impulse and plucked strings.
// They return plain Float32Arrays so they can be unit tested without Web Audio.

import type { Rng } from "./theory";

export function whiteNoise(length: number, rng: Rng): Float32Array {
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) out[i] = rng() * 2 - 1;
  return out;
}

/** Pink-ish noise (Paul Kellet's economy filter): softer and warmer than white noise. */
export function pinkNoise(length: number, rng: Rng): Float32Array {
  const out = new Float32Array(length);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  for (let i = 0; i < length; i++) {
    const w = rng() * 2 - 1;
    b0 = 0.99765 * b0 + w * 0.099046;
    b1 = 0.963 * b1 + w * 0.2965164;
    b2 = 0.57 * b2 + w * 1.0526913;
    out[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2;
  }
  return out;
}

/** Brown noise: a leaky random walk, a soft low rumble. */
export function brownNoise(length: number, rng: Rng): Float32Array {
  const out = new Float32Array(length);
  let last = 0;
  for (let i = 0; i < length; i++) {
    last = (last + 0.02 * (rng() * 2 - 1)) / 1.02;
    out[i] = last * 3.5;
  }
  return out;
}

/** Scales the buffer so its largest absolute sample equals `peak`. */
export function normalize(data: Float32Array, peak = 0.9): Float32Array {
  let max = 0;
  for (let i = 0; i < data.length; i++) max = Math.max(max, Math.abs(data[i]));
  if (max > 0) {
    const k = peak / max;
    for (let i = 0; i < data.length; i++) data[i] *= k;
  }
  return data;
}

/**
 * Makes a buffer loop seamlessly: the last `fade` samples are crossfaded into the start and then
 * dropped, so the end flows straight into the beginning.
 */
export function makeLoopable(data: Float32Array, fade: number): Float32Array {
  const f = Math.max(1, Math.min(fade, Math.floor(data.length / 2)));
  const out = data.slice(0, data.length - f);
  for (let i = 0; i < f; i++) {
    const x = i / f;
    out[i] = data[i] * Math.sqrt(x) + data[data.length - f + i] * Math.sqrt(1 - x);
  }
  return out;
}

/** Adds a decaying sine "ping" at `start` (in samples). */
function addPing(
  out: Float32Array,
  start: number,
  sampleRate: number,
  freq: number,
  decay: number,
  amp: number,
): void {
  const len = Math.min(out.length - start, Math.floor(decay * 6 * sampleRate));
  const w = (2 * Math.PI * freq) / sampleRate;
  const k = 1 / (decay * sampleRate);
  for (let i = 0; i < len; i++) out[start + i] += Math.sin(w * i) * Math.exp(-i * k) * amp;
}

/** Vinyl surface: faint hiss, a steady trickle of tiny ticks and the odd louder pop. */
export function vinylCrackle(sampleRate: number, seconds: number, rng: Rng): Float32Array {
  const len = Math.floor(sampleRate * seconds);
  const out = new Float32Array(len);
  let prev = 0;
  for (let i = 0; i < len; i++) {
    const w = rng() * 2 - 1;
    out[i] = (w - prev) * 0.012; // differenced = high-passed hiss
    prev = w;
  }
  const ticks = Math.floor(seconds * 14);
  for (let n = 0; n < ticks; n++) {
    const at = Math.floor(rng() * (len - 400));
    const big = rng() < 0.08;
    const amp = big ? 0.5 + rng() * 0.5 : 0.05 + rng() * 0.2;
    const width = big ? 40 + Math.floor(rng() * 80) : 3 + Math.floor(rng() * 10);
    for (let i = 0; i < width; i++) {
      out[at + i] += (rng() * 2 - 1) * amp * Math.exp(-i / (width * 0.3));
    }
  }
  return makeLoopable(normalize(out, 0.9), Math.floor(sampleRate * 0.05));
}

/**
 * Rain: pink noise that slowly swells and settles, sprinkled with droplets. `metal` makes the
 * droplets brighter and longer, like rain on a tin roof.
 */
export function rainNoise(
  sampleRate: number,
  seconds: number,
  rng: Rng,
  metal = false,
): Float32Array {
  const len = Math.floor(sampleRate * seconds);
  const out = pinkNoise(len, rng);
  // Two slow, incommensurate swells so the loop does not breathe on an obvious cycle.
  const p1 = rng() * Math.PI * 2;
  const p2 = rng() * Math.PI * 2;
  for (let i = 0; i < len; i++) {
    const t = i / sampleRate;
    out[i] *= 0.78 + 0.13 * Math.sin(t * 0.71 + p1) + 0.09 * Math.sin(t * 1.93 + p2);
  }
  const drops = Math.floor(seconds * (metal ? 26 : 34));
  for (let n = 0; n < drops; n++) {
    const at = Math.floor(rng() * len);
    const freq = metal ? 2200 + rng() * 5200 : 1400 + rng() * 3800;
    const decay = metal ? 0.006 + rng() * 0.03 : 0.002 + rng() * 0.006;
    const amp = (metal ? 0.05 : 0.08) + rng() * 0.18;
    addPing(out, at, sampleRate, freq, decay, amp);
  }
  return makeLoopable(normalize(out, 0.9), Math.floor(sampleRate * 0.25));
}

/**
 * Stereo impulse response for a small, warm room: a few early reflections, then exponentially
 * decaying noise that gets darker as it fades.
 */
export function impulseResponse(
  sampleRate: number,
  seconds: number,
  rng: Rng,
): [Float32Array, Float32Array] {
  const len = Math.max(1, Math.floor(sampleRate * seconds));
  const pre = Math.floor(sampleRate * 0.012);
  const channels: [Float32Array, Float32Array] = [new Float32Array(len), new Float32Array(len)];
  for (const ch of channels) {
    let lp = 0;
    for (let i = pre; i < len; i++) {
      const t = (i - pre) / sampleRate;
      const env = Math.exp((-6.9 * t) / seconds); // -60 dB at `seconds`
      const coeff = 0.75 - 0.6 * (i / len); // one-pole lowpass, closing over time
      lp += coeff * (rng() * 2 - 1 - lp);
      ch[i] = lp * env;
    }
    for (let r = 0; r < 6; r++) {
      const at = pre + Math.floor(rng() * sampleRate * 0.06);
      if (at < len) ch[at] += (rng() < 0.5 ? -1 : 1) * (0.5 - r * 0.06);
    }
    normalize(ch, 0.5);
  }
  return channels;
}

export interface Pluck {
  data: Float32Array;
  /** Playback rate that corrects the integer delay-line tuning error. */
  rate: number;
}

/**
 * Karplus-Strong plucked string. `brightness` (0..1) lowpasses the initial pluck, `damping`
 * (just below 1) sets how fast the string dies away.
 */
export function karplusStrong(
  sampleRate: number,
  freq: number,
  seconds: number,
  rng: Rng,
  brightness = 0.5,
  damping = 0.996,
): Pluck {
  // The averaging filter adds half a sample of delay: f = sr / (N + 0.5).
  const n = Math.max(2, Math.floor(sampleRate / freq - 0.5));
  const line = new Float32Array(n);
  let lp = 0;
  let mean = 0;
  for (let i = 0; i < n; i++) {
    lp += brightness * (rng() * 2 - 1 - lp);
    line[i] = lp;
    mean += lp;
  }
  mean /= n;
  for (let i = 0; i < n; i++) line[i] -= mean;

  const len = Math.floor(sampleRate * seconds);
  const data = new Float32Array(len);
  let idx = 0;
  for (let i = 0; i < len; i++) {
    const cur = line[idx];
    const next = line[idx + 1 === n ? 0 : idx + 1];
    data[i] = cur;
    line[idx] = damping * 0.5 * (cur + next);
    idx = idx + 1 === n ? 0 : idx + 1;
  }
  // Short fade at the end so a voice that plays to the end does not click.
  const tail = Math.min(len, Math.floor(sampleRate * 0.05));
  for (let i = 0; i < tail; i++) data[len - 1 - i] *= i / tail;
  normalize(data, 0.8);
  return { data, rate: (freq * (n + 0.5)) / sampleRate };
}
