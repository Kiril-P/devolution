// Deterministic randomness: the same save and the same question always give the same
// answer, in the browser and in tests. Never Math.random() in the rules.

/** A number in [0, 1) from any list of parts (FNV-1a, then a murmur3 finaliser). */
export function hash(...parts: (string | number)[]): number {
  let h = 2166136261;
  for (const part of parts) {
    const s = String(part);
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    h ^= 0x7c; // separator, so ("ab", "c") differs from ("a", "bc")
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** An integer in [lo, hi], inclusive. */
export function roll(lo: number, hi: number, ...parts: (string | number)[]): number {
  return lo + Math.floor(hash(...parts) * (hi - lo + 1));
}

/** -1..1, for market noise. */
export function signed(...parts: (string | number)[]): number {
  return hash(...parts) * 2 - 1;
}
