import { formatMoney, formatNumber } from "../format";
import type { AwaySummary } from "./types";

/**
 * Shorter breaks (a reload, a quick tab switch) get no pop-up: with staff, every reload
 * would credit a little progress and the pop-up would nag (spec §8).
 */
export const AWAY_MIN_SECONDS = 60;

/** A break of at least a minute in which the settle credited some progress. */
export function shouldShowAway(away: AwaySummary): boolean {
  const progress = away.loc > 0 || away.cash_change !== 0 || away.wages_paid > 0;
  return away.seconds >= AWAY_MIN_SECONDS && progress;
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
  /** The headline: the time the team was credited with (at most 8 h). */
  title: string;
  /** Label and value rows, in the order they are shown. */
  rows: [string, string][];
  notes: string[];
}

/** The pop-up's text, from the server's numbers only (never the browser's clock). */
export function awayText(away: AwaySummary): AwayText {
  const notes: string[] = [];
  if (away.capped)
    notes.push(
      `You were gone ${formatAwayTime(away.elapsed_seconds)}, but your team stops after 8 hours on their own.`,
    );
  if (away.quiet_quitting_started) {
    const when =
      away.payroll_ran_out_after === null
        ? ""
        : ` after ${formatAwayTime(away.payroll_ran_out_after)}`;
    notes.push(`Payroll bounced while you were away${when}. Your team is quietly quitting.`);
  }
  return {
    title: `Your team worked ${formatAwayTime(away.seconds)}`,
    rows: [
      ["Code written", `${formatNumber(away.loc)} LoC`],
      ["Cash billed", formatMoney(away.cash_billed)],
      ["Wages paid", formatMoney(away.wages_paid)],
    ],
    notes,
  };
}
