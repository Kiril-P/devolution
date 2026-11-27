import { useEffect, useState } from "react";
import type { Catalog, GameState } from "../game/types";

// Lifetime totals crossing a power of ten, and the first hire of every tier, get a
// banner, confetti and a cheer from the office.

export interface Milestone {
  id: number;
  title: string;
  text: string;
  visible: boolean;
}

/** What milestones are measured on. */
export interface Totals {
  loc: number;
  cash: number;
  /** Tiers with at least one hire. */
  tiers: string[];
}

const POWERS = [100, 1e3, 1e4, 1e5, 1e6, 1e7, 1e8, 1e9, 1e10, 1e11, 1e12, 1e13, 1e15];

export function shortPower(n: number) {
  if (n >= 1e12) return `${n / 1e12}T`;
  if (n >= 1e9) return `${n / 1e9}B`;
  if (n >= 1e6) return `${n / 1e6}M`;
  if (n >= 1e3) return `${n / 1e3}K`;
  return `${n}`;
}

export function totalsOf(state: GameState): Totals {
  return {
    loc: state.total_loc_earned,
    cash: state.total_cash_earned,
    tiers: state.staff.filter((s) => s.quantity > 0).map((s) => s.tier_id),
  };
}

/** True when `b` adds nothing to `a` (a laid-off tier stays in `a`, see below). */
const sameTotals = (a: Totals, b: Totals) =>
  a.loc === b.loc && a.cash === b.cash && b.tiers.every((t) => a.tiers.includes(t));

/** The biggest power of ten crossed going from `a` to `b`, if any. */
function crossed(a: number, b: number) {
  return [...POWERS].reverse().find((p) => a < p && b >= p);
}

/**
 * The milestone reached going from `prev` to `next`: a new tier first, then cash, then
 * lines of code. Null when nothing was crossed.
 */
export function detectMilestone(
  prev: Totals,
  next: Totals,
  catalog: Catalog | null,
): Omit<Milestone, "id" | "visible"> | null {
  const newTier = next.tiers.find((t) => !prev.tiers.includes(t));
  const tierName = newTier && catalog?.tiers.find((t) => t.id === newTier)?.name;
  if (tierName)
    return { title: "New hire", text: newTier === "mike" ? "Mike." : `Your first ${tierName}.` };
  const cash = crossed(prev.cash, next.cash);
  if (cash) return { title: "Milestone", text: `$${shortPower(cash)} earned, all time.` };
  const loc = crossed(prev.loc, next.loc);
  if (loc) return { title: "Milestone", text: `${shortPower(loc)} lines of code written.` };
  return null;
}

const SHOW_MS = 3400;

/**
 * Watches the totals while you play. Crossings are noticed between updates, so a reload
 * never replays them.
 */
export function useMilestones(state: GameState | null, catalog: Catalog | null) {
  const next = state && totalsOf(state);
  const [prev, setPrev] = useState(next);
  const [shown, setShown] = useState<Milestone | null>(null);
  // Adjusting state while rendering (React's pattern for reacting to a prop change).
  if (next && (!prev || !sameTotals(prev, next))) {
    // Remember every tier hired this session, so laying a tier off and hiring it again
    // doesn't announce "Your first ..." twice.
    setPrev({ ...next, tiers: [...new Set([...(prev?.tiers ?? []), ...next.tiers])] });
    const m = prev && detectMilestone(prev, next, catalog);
    if (m) setShown({ id: (shown?.id ?? 0) + 1, ...m, visible: true });
  }
  const visibleId = shown?.visible ? shown.id : 0;
  useEffect(() => {
    if (!visibleId) return;
    const t = window.setTimeout(
      () => setShown((s) => (s && s.id === visibleId ? { ...s, visible: false } : s)),
      SHOW_MS,
    );
    return () => window.clearTimeout(t);
  }, [visibleId]);
  return shown;
}
