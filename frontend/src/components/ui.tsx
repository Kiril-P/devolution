import type { ReactNode } from "react";
import { formatMoney, formatNumber } from "../format";
import type { Content } from "../game/model";

// Small shared pieces for the v3 windows (styles/tycoon.css).

export function Meter(props: {
  value: number;
  max: number;
  tone?: "loc" | "money" | "bad" | "xp";
  label?: string;
}) {
  const pct = meterPercent(props.value, props.max);
  return (
    <span
      className={`meter meter--${props.tone ?? "loc"}`}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pct)}
      aria-label={props.label}
    >
      <span className="meter__fill" style={{ width: `${pct}%` }} />
    </span>
  );
}

/** How full a meter is drawn, 0..100. Short of the max it stops at 99%, so a bar never
    looks finished while there is still something left (1,280 of 1,290 LOC). */
export function meterPercent(value: number, max: number): number {
  if (!(max > 0)) return 0;
  if (value >= max) return 100;
  return Math.min(99, Math.max(0, Math.floor((value / max) * 100)));
}

export function Section(props: { title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <section className="sect">
      <h3 className="sect__title">
        {props.title}
        {props.note && <span className="sect__note">{props.note}</span>}
      </h3>
      {props.children}
    </section>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}

export const money = formatMoney;

/** Why something can't be bought with the cash at hand, or null: "Costs $400. You have $120." */
export function costBlock(cash: number, price: number): string | null {
  return cash < price ? `Costs ${formatMoney(price)}. You have ${formatMoney(cash)}.` : null;
}
export const loc = (n: number) => `${formatNumber(n)} LOC`;

/** Exact below a million, where a cut-off "1.2K / 1.2K" would hide the last lines. */
const exact = (n: number) =>
  n < 1_000_000 ? Math.floor(n).toLocaleString("en-US") : formatNumber(n);

/** A project's code so far: "1,250 / 1,290 LOC · 40 to go". */
export function locProgress(done: number, total: number): string {
  const left = Math.ceil(Math.max(0, total - done) - 1e-9);
  return `${exact(Math.min(done, total))} / ${exact(total)} LOC${left > 0 ? ` · ${exact(left)} to go` : ""}`;
}

/** "×1.25" with a colour for good/bad. */
export function Mult({ value }: { value: number }) {
  const cls = value > 1.001 ? "good" : value < 0.999 ? "bad" : "muted";
  return <span className={cls}>×{value.toFixed(2)}</span>;
}

/** Real seconds as "45 s" / "3 min". */
/** Bugs (or anything) per second as a per-minute figure: "0.4", "12", "1,340". */
export function perMinute(perSecond: number): string {
  const m = perSecond * 60;
  return m >= 10 ? formatNumber(Math.round(m)) : (Math.round(m * 10) / 10).toString();
}

export function realTime(seconds: number): string {
  if (!Number.isFinite(seconds)) return "never";
  if (seconds < 90) return `${Math.max(1, Math.round(seconds))} s`;
  if (seconds < 3600) return `${Math.round(seconds / 60)} min`;
  return `${(seconds / 3600).toFixed(1)} h`;
}

/** In-game days as "1 day" / "3 weeks" / "5 months" / "2.5 years". Each unit hands over
    to the next where both round to the same length, so a countdown never jumps up (45
    days is "6 weeks" everywhere, not "2 months" on the offer and "6 weeks" once taken). */
export function gameTime(c: Content, days: number): string {
  const m = days / c.balance.days_per_month;
  if (days < 13.5) {
    const n = Math.max(1, Math.round(days));
    return `${n} day${n === 1 ? "" : "s"}`;
  }
  if (days < 7 * 8.5) return `${Math.round(days / 7)} weeks`;
  if (m < 23.5) return `${Math.max(2, Math.round(m))} months`;
  return `${(m / 12).toFixed(1)} years`;
}

/** In-game days with the real time they take: "6 weeks (≈ 2 min)". */
export function gameAndRealTime(c: Content, days: number): string {
  return `${gameTime(c, days)} (≈ ${realTime(Math.max(0, days) * c.balance.seconds_per_day)})`;
}

export const nameOf = (items: { id: string; name: string }[], id: string) =>
  items.find((x) => x.id === id)?.name ?? id;
