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
  const pct = props.max > 0 ? Math.min(100, Math.max(0, (props.value / props.max) * 100)) : 0;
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
export const loc = (n: number) => `${formatNumber(n)} LOC`;

/** "×1.25" with a colour for good/bad. */
export function Mult({ value }: { value: number }) {
  const cls = value > 1.001 ? "good" : value < 0.999 ? "bad" : "muted";
  return <span className={cls}>×{value.toFixed(2)}</span>;
}

/** Real seconds as "45 s" / "3 min". */
export function realTime(seconds: number): string {
  if (!Number.isFinite(seconds)) return "never";
  if (seconds < 90) return `${Math.max(1, Math.round(seconds))} s`;
  if (seconds < 3600) return `${Math.round(seconds / 60)} min`;
  return `${(seconds / 3600).toFixed(1)} h`;
}

/** In-game days as "3 weeks" / "5 months" / "2.5 years". */
export function gameTime(c: Content, days: number): string {
  const m = days / c.balance.days_per_month;
  if (days < 14) return `${Math.max(1, Math.round(days))} days`;
  if (m < 1.5) return `${Math.round(days / 7)} weeks`;
  if (m < 24) return `${Math.round(m)} months`;
  return `${(m / 12).toFixed(1)} years`;
}

export const nameOf = (items: { id: string; name: string }[], id: string) =>
  items.find((x) => x.id === id)?.name ?? id;
