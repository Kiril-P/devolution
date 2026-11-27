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

/** Rates: "11", "1.25", "12.3" below 1 000, then the same suffixes as formatNumber. */
export function formatRate(value: number): string {
  const n = Math.abs(value);
  if (n >= 1000) return formatNumber(value);
  if (Number.isInteger(value)) return value.toString();
  return Number(value.toFixed(n < 10 ? 2 : 1)).toString();
}

/** "$1,280" below a million (cash is what players watch), then "$1.2M". */
export function formatMoney(value: number): string {
  const sign = value < 0 ? "−" : "";
  const n = Math.abs(value);
  if (n < 1_000_000) return `${sign}$${Math.floor(n).toLocaleString("en-US")}`;
  return `${sign}$${formatNumber(n)}`;
}

/** Small amounts that matter to the cent, like wages: "$3.50", "$1,234.50", "$1.2M". */
export function formatCents(value: number): string {
  const sign = value < 0 ? "−" : "";
  const n = Math.abs(value);
  if (n < 1_000_000)
    return `${sign}$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return `${sign}$${formatNumber(n)}`;
}

/** Short money for tight spots like a roster card's wage: "$56.70", "$573", "$1.2K". At
    most 7 characters, so the card never wraps. */
export function formatShortMoney(value: number): string {
  const sign = value < 0 ? "−" : "";
  const n = Math.abs(value);
  if (n < 100) return `${sign}$${n.toFixed(2)}`;
  if (n < 1000) return `${sign}$${Math.floor(n)}`;
  return `${sign}$${formatNumber(n)}`;
}

/** Net cash per second for the header: "+$2.50/s", "−$1.50/s". */
export function formatCashRate(value: number): string {
  const sign = value < 0 ? "−" : "+";
  const n = Math.abs(value);
  return `${sign}$${n < 1000 ? n.toFixed(2) : formatNumber(n)}/s`;
}

/** 853.3 → "14:13", 4000 → "1:06:40". */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/**
 * The header's per-month money: app income and wages, each labelled. Not a net: contract
 * payouts come once, on delivery, so "apps − wages" can be negative while cash goes up.
 */
export function monthlyFlows(
  appsPerMonth: number,
  wagesPerMonth: number,
): { label: "apps" | "wages"; text: string; tone: "good" | "bad" }[] {
  const flows: { label: "apps" | "wages"; text: string; tone: "good" | "bad" }[] = [];
  if (appsPerMonth >= 1)
    flows.push({ label: "apps", text: `+${formatMoney(appsPerMonth)}/mo apps`, tone: "good" });
  if (wagesPerMonth >= 1)
    flows.push({ label: "wages", text: `−${formatMoney(wagesPerMonth)}/mo wages`, tone: "bad" });
  return flows;
}
