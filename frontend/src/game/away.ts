import { formatMoney, formatNumber } from "../format";
import type { AwaySummary } from "./types";

/** Shorter breaks (a reload, a quick tab switch) don't get a pop-up (spec §8). */
export const AWAY_MIN_SECONDS = 60;

export function shouldShowAway(away: AwaySummary): boolean {
  return away.seconds >= AWAY_MIN_SECONDS;
}

/** 59 → "59 s", 300 → "5 min", 7500 → "2 h 5 min", 93600 → "1 d 2 h". */
export function formatAwayTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60) % 60;
  const h = Math.floor(s / 3600) % 24;
  const d = Math.floor(s / 86400);
  if (d > 0) return h > 0 ? `${d} d ${h} h` : `${d} d`;
  if (h > 0) return m > 0 ? `${h} h ${m} min` : `${h} h`;
  return `${m} min`;
}

export interface AwayText {
  time: string;
  /** Label and value rows, in the order they are shown. */
  rows: [string, string][];
  notes: string[];
}

/** The pop-up's text, from the server's numbers only (never the browser's clock). */
export function awayText(away: AwaySummary): AwayText {
  const notes: string[] = [];
  if (away.capped)
    notes.push(`Your team stops after 8 hours on their own, so only the first 8 h counted.`);
  if (away.quiet_quitting_started) {
    const when =
      away.payroll_ran_out_after === null
        ? ""
        : ` after ${formatAwayTime(away.payroll_ran_out_after)}`;
    notes.push(`Payroll bounced while you were away${when}. Your team is quietly quitting.`);
  }
  return {
    time: formatAwayTime(away.elapsed_seconds),
    rows: [
      ["Code written", `${formatNumber(away.loc)} LoC`],
      ["Cash billed", formatMoney(away.cash_billed)],
      ["Wages paid", formatMoney(away.wages_paid)],
    ],
    notes,
  };
}
