const SUFFIXES = ["", "K", "M", "B", "T", "Qa", "Qi"];

/** 999 → "999", 1234 → "1.2K", 3_500_000 → "3.5M" (spec §8). */
export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return "∞";
  const sign = value < 0 ? "-" : "";
  let n = Math.abs(value);
  if (n < 1000) return sign + Math.floor(n).toString();
  let tier = 0;
  while (n >= 1000 && tier < SUFFIXES.length - 1) {
    n /= 1000;
    tier += 1;
  }
  // Truncate (not round) so 999.96K never shows as "1000.0K".
  const truncated = Math.floor(n * 10) / 10;
  return `${sign}${truncated.toFixed(1)}${SUFFIXES[tier]}`;
}
